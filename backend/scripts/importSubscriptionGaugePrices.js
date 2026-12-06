import "../config/env.js";
import {readFile} from "node:fs/promises";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";

import mysql from "mysql2/promise";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const DATASET_URL = "https://subscriptiongauge.com/llms.txt";

const LIVE_TABLE = "sg_plan_prices";
const STAGING_TABLE = "sg_plan_prices_staging";
const SWAP_TABLE = "sg_plan_prices_swap";

const BATCH_SIZE = 250;

// Use the same CA certificate configuration as your
// working provider mapping importer.
const certificate = await readFile(resolve(__dirname, "../config/DigiCertGlobalRootG2.crt.pem"));

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD ?? "",
    database: process.env.DB_NAME,

    ssl: {
        ca: certificate,
        rejectUnauthorized: true
    },

    waitForConnections: true,
    connectionLimit: 2,
    charset: "utf8mb4"
});

// --------------------------------------------------
// SQL table creation
// --------------------------------------------------

function createTableSQL(tableName) {
    return `
    CREATE TABLE IF NOT EXISTS ${tableName} (
      plan_price_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

      sg_service_id INT UNSIGNED NOT NULL,
      service_name VARCHAR(200) NOT NULL,
      plan_name VARCHAR(191) NOT NULL,

      price DECIMAL(10,2) NOT NULL,
      currency CHAR(3) NOT NULL DEFAULT 'USD',

      billing_interval_unit ENUM('month', 'year') NOT NULL,
      monthly_equivalent DECIMAL(10,4) NOT NULL,

      verification_status ENUM('checked', 'pending') NOT NULL,
      price_checked_date DATE NULL,
      dataset_updated DATE NOT NULL,

      source_url VARCHAR(1000) NOT NULL,
      service_url VARCHAR(1000) NOT NULL,
      raw_plan_text TEXT NOT NULL,

      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

      PRIMARY KEY (plan_price_id),

      UNIQUE KEY uq_sg_plan_billing (
        sg_service_id,
        plan_name,
        billing_interval_unit
      ),

      INDEX idx_sg_service (sg_service_id),
      INDEX idx_sg_service_name (service_name)

    ) ENGINE=InnoDB
      DEFAULT CHARSET=utf8mb4
      COLLATE=utf8mb4_unicode_ci
  `;
}

// --------------------------------------------------
// General helpers
// --------------------------------------------------

function normalizeName(name) {
    return String(name)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function toMySQLDate(dateText) {
    const date = new Date(dateText);

    if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid date: ${dateText}`);
    }

    return date.toISOString().slice(0, 10);
}

function parsePositiveId(value) {
    const id = Number(value);

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error(`Invalid SG service ID: ${value}`);
    }

    return id;
}

// --------------------------------------------------
// Get SG service IDs from provider_id_map
// --------------------------------------------------

async function getSGServices(connection) {
    const [rows] = await connection.execute(`
    SELECT DISTINCT
      external_provider_id,
      external_provider_name
    FROM provider_id_map
    WHERE source_system = 'SG'
    ORDER BY external_provider_id
  `);

    if (rows.length === 0) {
        throw new Error("No SG services found in provider_id_map.");
    }

    const servicesByName = new Map();
    const namesById = new Map();

    for (const row of rows) {
        const id = parsePositiveId(row.external_provider_id);
        const name = String(row.external_provider_name).trim();

        const normalized = normalizeName(name);

        if (!name || !normalized) {
            throw new Error(`Invalid SG service name for ID ${id}.`);
        }

        // One ID must always refer to one service name.
        if (namesById.has(id) && namesById.get(id) !== name) {
            throw new Error(`SG service ID ${id} has inconsistent names.`);
        }

        namesById.set(id, name);

        // One normalized name must identify one SG service ID.
        const existing = servicesByName.get(normalized);

        if (existing && existing.id !== id) {
            throw new Error(`Multiple SG IDs found for service "${name}".`);
        }

        servicesByName.set(normalized, {id, name});
    }

    return servicesByName;
}

// --------------------------------------------------
// Parse SubscriptionGauge feed
// --------------------------------------------------

function parseFeed(content) {
    const datasetMatch = content.match(/^Last updated:\s*(\d{4}-\d{2}-\d{2})/m);

    if (!datasetMatch) {
        throw new Error("Could not find the dataset update date.");
    }

    const datasetUpdated = datasetMatch[1];

    if (!content.includes("## Services")) {
        throw new Error("Unexpected SubscriptionGauge feed format.");
    }

    const lines = content.split(/\r?\n/);
    const services = new Map();

    for (let i = 0; i < lines.length; i++) {
        const match = lines[i].match(/^-\s+(.+?)\s+\(([^)]+)\):\s*(.*)$/);

        if (!match) continue;

        const [, serviceName, category, details] = match;

        // We only want the streaming-video category.
        if (category.trim().toLowerCase() !== "streaming-video") {
            continue;
        }

        const normalizedName = normalizeName(serviceName);

        if (services.has(normalizedName)) {
            throw new Error(`Duplicate service in feed: ${serviceName}`);
        }

        const sourceMatch = details.match(/Source:\s*(https?:\/\/\S+)/i);

        const checkedMatch = details.match(/Last checked\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/i);

        const pending = /\bCheck pending\b/i.test(details);

        if (!sourceMatch) {
            throw new Error(`Missing source URL for ${serviceName}.`);
        }

        if (!checkedMatch && !pending) {
            throw new Error(`Missing price verification date/status for ${serviceName}.`);
        }

        // The line immediately following the service entry
        // contains its SubscriptionGauge service page URL.
        const serviceUrl = lines
            .slice(i + 1)
            .find((line) => line.trim().length > 0)
            ?.trim();

        if (!serviceUrl?.startsWith("https://subscriptiongauge.com/")) {
            throw new Error(`Missing service page URL for ${serviceName}.`);
        }

        // Remove metadata from the plan portion of the line.
        const metadataPositions = [
            details.search(/\s+Last checked\s+/i),
            details.search(/\s+Check pending\b/i),
            details.search(/\s+Source:\s+/i)
        ].filter((position) => position >= 0);

        if (metadataPositions.length === 0) {
            throw new Error(`Could not isolate plans for ${serviceName}.`);
        }

        const planText = details
            .slice(0, Math.min(...metadataPositions))
            .replace(/[.;\s]+$/, "")
            .trim();

        const planSegments = planText.split(/\s*;\s*/).filter(Boolean);

        if (planSegments.length === 0) {
            throw new Error(`No plans found for ${serviceName}.`);
        }

        services.set(normalizedName, {
            serviceName,
            sourceUrl: sourceMatch[1].replace(/[.)]+$/, ""),
            serviceUrl,
            verificationStatus: pending ? "pending" : "checked",
            checkedDate: checkedMatch ? toMySQLDate(checkedMatch[1]) : null,
            planSegments
        });
    }

    if (services.size === 0) {
        throw new Error("No streaming-video services found.");
    }

    return {datasetUpdated, services};
}

// --------------------------------------------------
// Parse individual plans and prices
// --------------------------------------------------

function parsePlanPrices(service, rawPlanText, sgService) {
    const priceRegex = /\$\s*([\d,]+(?:\.\d{1,2})?)\s*\/\s*(mo|month|yr|year)\b/gi;

    const matches = [...rawPlanText.matchAll(priceRegex)];

    if (matches.length === 0) {
        throw new Error(`No supported price found in plan: ${rawPlanText}`);
    }

    const firstPricePosition = matches[0].index;

    const planName = rawPlanText
        .slice(0, firstPricePosition)
        .replace(/[·\s]+$/, "")
        .trim();

    if (!planName || planName.length > 191) {
        throw new Error(`Invalid plan name for ${service.serviceName}: ${planName}`);
    }

    return matches.map((match) => {
        const amount = Number(match[1].replace(/,/g, ""));

        if (!Number.isFinite(amount) || amount < 0) {
            throw new Error(`Invalid price: ${match[0]}`);
        }

        const unitText = match[2].toLowerCase();

        const billingIntervalUnit = unitText === "mo" || unitText === "month" ? "month" : "year";

        const monthlyEquivalent = billingIntervalUnit === "month" ? amount : amount / 12;

        return {
            sgServiceId: sgService.id,
            serviceName: sgService.name,
            planName,
            price: amount.toFixed(2),
            currency: "USD",
            billingIntervalUnit,
            monthlyEquivalent: monthlyEquivalent.toFixed(4),
            verificationStatus: service.verificationStatus,
            checkedDate: service.checkedDate,
            sourceUrl: service.sourceUrl,
            serviceUrl: service.serviceUrl,
            rawPlanText
        };
    });
}

// --------------------------------------------------
// Batched database insertion
// --------------------------------------------------

async function insertBatch(connection, rows) {
    if (rows.length === 0) return;

    const placeholders = rows.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?,?)").join(",");

    const parameters = rows.flatMap((row) => [
        row.sgServiceId,
        row.serviceName,
        row.planName,
        row.price,
        row.currency,
        row.billingIntervalUnit,
        row.monthlyEquivalent,
        row.verificationStatus,
        row.checkedDate,
        row.datasetUpdated,
        row.sourceUrl,
        row.serviceUrl,
        row.rawPlanText
    ]);

    await connection.execute(
        `
      INSERT INTO ${STAGING_TABLE} (
        sg_service_id,
        service_name,
        plan_name,
        price,
        currency,
        billing_interval_unit,
        monthly_equivalent,
        verification_status,
        price_checked_date,
        dataset_updated,
        source_url,
        service_url,
        raw_plan_text
      )
      VALUES ${placeholders}
    `,
        parameters
    );
}

// --------------------------------------------------
// Main import
// --------------------------------------------------

async function importPrices() {
    let connection;

    try {
        console.log("Downloading SubscriptionGauge feed...");

        const response = await fetch(DATASET_URL, {
            signal: AbortSignal.timeout(30000),
            headers: {
                Accept: "text/plain"
            }
        });

        if (!response.ok) {
            throw new Error(`SubscriptionGauge download failed: HTTP ${response.status}`);
        }

        const content = await response.text();

        connection = await pool.getConnection();

        // Read the existing SG service IDs and names.
        const sgServices = await getSGServices(connection);

        console.log(`Found ${sgServices.size} SG services in database.`);

        // Parse the downloaded feed.
        const {datasetUpdated, services} = parseFeed(content);

        // Match every database service to the feed.
        const matchedServices = [];

        for (const [normalizedName, sgService] of sgServices) {
            const feedService = services.get(normalizedName);

            if (!feedService) {
                throw new Error(
                    `SubscriptionGauge feed does not contain "${sgService.name}". ` +
                        "The existing price table was not changed."
                );
            }

            matchedServices.push({
                sgService,
                feedService
            });
        }

        console.log(`Matched ${matchedServices.length} streaming-video services.`);

        // Generate all plan/billing-option records before
        // replacing anything in the live table.
        const priceRows = [];

        for (const {sgService, feedService} of matchedServices) {
            for (const segment of feedService.planSegments) {
                const plans = parsePlanPrices(feedService, segment, sgService);

                priceRows.push(...plans);
            }
        }

        if (priceRows.length === 0) {
            throw new Error("No price records were generated.");
        }

        // Attach the dataset date to every row.
        for (const row of priceRows) {
            row.datasetUpdated = datasetUpdated;
        }

        // Ensure the live and staging tables exist.
        await connection.query(createTableSQL(LIVE_TABLE));
        await connection.query(createTableSQL(STAGING_TABLE));

        // Only clear staging. The live table remains untouched.
        await connection.query(`TRUNCATE TABLE ${STAGING_TABLE}`);

        console.log(`Preparing to import ${priceRows.length} price records...`);

        // Insert records in batches.
        for (let i = 0; i < priceRows.length; i += BATCH_SIZE) {
            const batch = priceRows.slice(i, i + BATCH_SIZE);

            await insertBatch(connection, batch);
        }

        // Atomically swap staging and live tables.
        await connection.query(`
      RENAME TABLE
        ${LIVE_TABLE} TO ${SWAP_TABLE},
        ${STAGING_TABLE} TO ${LIVE_TABLE},
        ${SWAP_TABLE} TO ${STAGING_TABLE}
    `);

        // Report results.
        const monthlyCount = priceRows.filter((row) => row.billingIntervalUnit === "month").length;

        const annualCount = priceRows.filter((row) => row.billingIntervalUnit === "year").length;

        const pendingCount = priceRows.filter((row) => row.verificationStatus === "pending").length;

        console.log("\nSubscriptionGauge price import successful!");
        console.log(`Services matched: ${matchedServices.length}`);
        console.log(`Total price records: ${priceRows.length}`);
        console.log(`Monthly prices: ${monthlyCount}`);
        console.log(`Annual prices: ${annualCount}`);
        console.log(`Pending verification: ${pendingCount}`);
        console.log(`Dataset updated: ${datasetUpdated}`);
    } catch (error) {
        console.error("\nSubscriptionGauge import failed:");
        console.error(error.message);

        throw error;
    } finally {
        if (connection) connection.release();

        await pool.end();
    }
}

importPrices().catch(() => {
    process.exitCode = 1;
});
