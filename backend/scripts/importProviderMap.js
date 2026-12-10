/**
 * @file Imports the normalized provider ID mapping CSV into MySQL.
 *
 * Maps TMDB providers to SubscriptionGauge (SG) and Watchmode (WM) provider
 * identifiers, retaining optional Watchmode host information, relationship
 * types, confidence values, and notes. Reads data/provider_id_map_normalized.csv
 * and validates required columns, identifiers, and mapping consistency before
 * connecting to the database.
 *
 * Creates provider_id_map if necessary, then replaces its contents within a
 * transaction. Failed replacement operations are rolled back. The script uses
 * the backend environment configuration and a CA-verified MySQL connection,
 * reports import counts, and closes its database resources.
 *
 * @example
 * node scripts/importProviderMap.js
 */

import "../config/env.js";
import {readFile} from "node:fs/promises";
import {resolve, dirname} from "node:path";
import {fileURLToPath} from "node:url";

import {parse} from "csv-parse/sync";
import mysql from "mysql2/promise";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const scriptDirectory = dirname(fileURLToPath(import.meta.url));

const caCertificate = await readFile(
    resolve(scriptDirectory, "../config/DigiCertGlobalRootG2.crt.pem")
);

const CSV_PATH = resolve(scriptDirectory, "../data/provider_id_map_normalized.csv");

const TABLE_NAME = "provider_id_map";

// --------------------------------------------------
// SQL statements
// --------------------------------------------------

const CREATE_TABLE_SQL = `
    CREATE TABLE IF NOT EXISTS provider_id_map (
        tmdb_provider_id INT UNSIGNED NOT NULL,
        tmdb_provider_name VARCHAR(200) NOT NULL,

        source_system ENUM('SG', 'WM') NOT NULL,

        external_provider_id INT UNSIGNED NOT NULL,
        external_provider_name VARCHAR(200) NOT NULL,

        wm_host_source_id INT UNSIGNED NULL,
        wm_host_source_name VARCHAR(200) NULL,

        relationship_type VARCHAR(40) NOT NULL,
        confidence VARCHAR(30) NOT NULL,

        notes TEXT NULL,

        PRIMARY KEY (
            tmdb_provider_id,
            source_system,
            external_provider_id
        ),

        INDEX idx_external_provider (
            source_system,
            external_provider_id
        )

    ) ENGINE=InnoDB
      DEFAULT CHARSET=utf8mb4
      COLLATE=utf8mb4_unicode_ci;
`;

const INSERT_SQL = `
    INSERT INTO provider_id_map (
        tmdb_provider_id,
        tmdb_provider_name,
        source_system,
        external_provider_id,
        external_provider_name,
        wm_host_source_id,
        wm_host_source_name,
        relationship_type,
        confidence,
        notes
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

// --------------------------------------------------
// Validation helpers
// --------------------------------------------------

/**
 * Converts a required CSV identifier to a positive, safe integer.
 *
 * @param {string} value - Identifier from the CSV record.
 * @param {string} fieldName - Column name used in validation errors.
 * @param {number} rowNumber - Reported CSV row number.
 * @returns {number} Validated identifier.
 * @throws {Error} If the value is not a positive, safe integer.
 */
function requiredId(value, fieldName, rowNumber) {
    const id = Number(value);

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error(`Invalid ${fieldName} on CSV row ${rowNumber}: ${value}`);
    }

    return id;
}

/**
 * Converts an optional CSV identifier, preserving missing values as null.
 *
 * @param {string|null|undefined} value - Optional identifier from the CSV record.
 * @param {string} fieldName - Column name used in validation errors.
 * @param {number} rowNumber - Reported CSV row number.
 * @returns {?number} Validated identifier, or null if the value is absent or blank.
 * @throws {Error} If a nonblank value is not a positive, safe integer.
 */
function optionalId(value, fieldName, rowNumber) {
    if (value === undefined || value === null || value.trim() === "") {
        return null;
    }

    return requiredId(value, fieldName, rowNumber);
}

/**
 * Validates and trims a required CSV text field.
 *
 * @param {string|undefined} value - Text from the CSV record.
 * @param {string} fieldName - Column name used in validation errors.
 * @param {number} rowNumber - Reported CSV row number.
 * @returns {string} Nonempty, trimmed text.
 * @throws {Error} If the value is missing or blank.
 */
function requiredText(value, fieldName, rowNumber) {
    if (!value || value.trim() === "") {
        throw new Error(`Missing ${fieldName} on CSV row ${rowNumber}`);
    }

    return value.trim();
}

// --------------------------------------------------
// Read and validate CSV
// --------------------------------------------------

/**
 * Reads, validates, and converts the provider mapping CSV into SQL rows.
 *
 * Checks required columns, supported source systems, required field values,
 * unique composite mapping keys, and consistent names for each TMDB provider
 * ID. Returns values in the order expected by INSERT_SQL.
 *
 * @returns {Promise<Array<Array<string|number|null>>>} Validated SQL parameter rows.
 * @throws {Error} If reading, parsing, or validating the CSV fails.
 */
async function loadCsv() {
    const csvText = await readFile(CSV_PATH, "utf8");

    const records = parse(csvText, {
        columns: true,
        skip_empty_lines: true,
        bom: true,
        trim: true
    });

    if (records.length === 0) {
        throw new Error("The CSV file contains no mapping records.");
    }

    const requiredColumns = [
        "tmdb_provider_id",
        "tmdb_provider_name",
        "source_system",
        "external_provider_id",
        "external_provider_name",
        "wm_host_source_id",
        "wm_host_source_name",
        "relationship_type",
        "confidence",
        "notes"
    ];

    const actualColumns = Object.keys(records[0]);

    for (const column of requiredColumns) {
        if (!actualColumns.includes(column)) {
            throw new Error(`Missing CSV column: ${column}`);
        }
    }

    const seenKeys = new Set();
    const seenTmdbNames = new Map();

    const rows = records.map((record, index) => {
        // CSV line 1 contains the header.
        const rowNumber = index + 2;

        const tmdbId = requiredId(record.tmdb_provider_id, "tmdb_provider_id", rowNumber);

        const tmdbName = requiredText(record.tmdb_provider_name, "tmdb_provider_name", rowNumber);

        const sourceSystem = requiredText(record.source_system, "source_system", rowNumber);

        if (!["SG", "WM"].includes(sourceSystem)) {
            throw new Error(`Invalid source_system on CSV row ${rowNumber}: ${sourceSystem}`);
        }

        const externalId = requiredId(
            record.external_provider_id,
            "external_provider_id",
            rowNumber
        );

        const externalName = requiredText(
            record.external_provider_name,
            "external_provider_name",
            rowNumber
        );

        const hostId = optionalId(record.wm_host_source_id, "wm_host_source_id", rowNumber);

        const hostName = record.wm_host_source_name || null;

        const relationshipType = requiredText(
            record.relationship_type,
            "relationship_type",
            rowNumber
        );

        const confidence = requiredText(record.confidence, "confidence", rowNumber);

        const notes = record.notes || null;

        // Ensure a TMDB ID always has the same name.
        if (seenTmdbNames.has(tmdbId) && seenTmdbNames.get(tmdbId) !== tmdbName) {
            throw new Error(`Conflicting TMDB provider names for ID ${tmdbId}.`);
        }

        seenTmdbNames.set(tmdbId, tmdbName);

        // Check for duplicate mapping combinations.
        const compositeKey = `${tmdbId}-${sourceSystem}-${externalId}`;

        if (seenKeys.has(compositeKey)) {
            throw new Error(`Duplicate mapping on CSV row ${rowNumber}: ${compositeKey}`);
        }

        seenKeys.add(compositeKey);

        return [
            tmdbId,
            tmdbName,
            sourceSystem,
            externalId,
            externalName,
            hostId,
            hostName,
            relationshipType,
            confidence,
            notes
        ];
    });

    return rows;
}

// --------------------------------------------------
// Import CSV into MySQL
// --------------------------------------------------

/**
 * Replaces the provider ID mapping table with validated CSV records.
 *
 * Validates the CSV and required database environment variables, creates a
 * CA-verified MySQL pool, and ensures the target table exists. Deletes existing
 * records and inserts the new records within one transaction. Rolls back an
 * active transaction on failure and releases the connection and pool.
 *
 * @returns {Promise<void>} Resolves after the import and resource cleanup complete.
 * @throws {Error} If validation, database access, or the import fails.
 */
async function importProviderMap() {
    const rows = await loadCsv();

    const requiredEnv = ["DB_HOST", "DB_USER", "DB_NAME"];

    for (const variable of requiredEnv) {
        if (!process.env[variable]) {
            throw new Error(`Missing environment variable: ${variable}`);
        }
    }

    const pool = mysql.createPool({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD ?? "",
        database: process.env.DB_NAME,

        ssl: {
            ca: caCertificate,
            rejectUnauthorized: true
        },

        waitForConnections: true,
        connectionLimit: 2,
        charset: "utf8mb4"
    });

    let connection;
    let transactionStarted = false;

    try {
        connection = await pool.getConnection();

        // Create the table if it doesn't already exist.
        await connection.execute(CREATE_TABLE_SQL);

        // Start an atomic replacement of the table contents.
        await connection.beginTransaction();
        transactionStarted = true;

        await connection.execute(`DELETE FROM ${TABLE_NAME}`);

        // Insert each CSV record using SQL placeholders.
        for (const row of rows) {
            await connection.execute(INSERT_SQL, row);
        }

        await connection.commit();
        transactionStarted = false;

        // Display import summary.
        const sgCount = rows.filter((row) => row[2] === "SG").length;
        const wmCount = rows.filter((row) => row[2] === "WM").length;

        console.log("Provider mapping import successful!");
        console.log(`Total records: ${rows.length}`);
        console.log(`SG mappings: ${sgCount}`);
        console.log(`WM mappings: ${wmCount}`);
    } catch (error) {
        if (transactionStarted && connection) {
            await connection.rollback();
        }

        throw error;
    } finally {
        if (connection) {
            connection.release();
        }

        await pool.end();
    }
}

// --------------------------------------------------
// Execute
// --------------------------------------------------

importProviderMap().catch((error) => {
    console.error("Provider mapping import failed:");
    console.error(error.message);

    process.exitCode = 1;
});
