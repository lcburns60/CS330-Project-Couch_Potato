/**
 * @file Imports the Watchmode title ID mapping dataset into MySQL.
 *
 * Downloads the authenticated Watchmode CSV dataset and streams its records
 * rather than loading the entire file into memory. Resolves supported column
 * name variations and normalizes Watchmode, TMDB, and IMDb identifiers. Stores
 * TMDB media types as "movie", "show", or null when the type cannot be determined.
 *
 * Requires WATCHMODE_API_KEY and the backend database configuration. Loads
 * records into wm_title_id_map_staging in batches of up to 500, then replaces
 * wm_title_id_map using a single MySQL RENAME TABLE statement after the entire
 * nonempty dataset has been processed successfully. The previous live table
 * becomes the staging table.
 *
 * Logs import and TMDB mapping counts, reports failures, and releases database
 * and stream resources.
 *
 * @example
 * node scripts/importWatchmodeTitleMap.js
 */

/**
 * Normalized cross-provider title identifiers for insertion into MySQL.
 *
 * @typedef {Object} TitleMapping
 * @property {number} watchmodeId - Required Watchmode title ID.
 * @property {?number} tmdbId - TMDB title ID, if present.
 * @property {("movie"|"show"|null)} tmdbMediaType - Normalized TMDB media type.
 * @property {?string} imdbId - IMDb title ID, if present.
 */

import "../config/env.js";
import {readFile} from "node:fs/promises";
import {dirname, resolve} from "node:path";
import {Readable} from "node:stream";
import {fileURLToPath} from "node:url";

import {parse} from "csv-parse";
import mysql from "mysql2/promise";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const DATASET_URL = "https://api.watchmode.com/datasets/title_id_map.csv";

const LIVE_TABLE = "wm_title_id_map";
const STAGING_TABLE = "wm_title_id_map_staging";
const SWAP_TABLE = "wm_title_id_map_swap";

const BATCH_SIZE = 500;

const apiKey = process.env.WATCHMODE_API_KEY;

if (!apiKey) {
    throw new Error("Missing WATCHMODE_API_KEY in environment.");
}

// Use the same CA certificate and database settings
// that worked in your provider mapping importer.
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

/**
 * Builds the SQL statement for a Watchmode title mapping table.
 *
 * Defines a primary key on the Watchmode ID and lookup indexes for TMDB
 * media type/ID pairs and IMDb IDs.
 *
 * @param {string} tableName - Trusted internal table name, interpolated into SQL.
 * @returns {string} CREATE TABLE IF NOT EXISTS statement.
 */
function createTableSQL(tableName) {
    return `
    CREATE TABLE IF NOT EXISTS ${tableName} (
      watchmode_id BIGINT UNSIGNED NOT NULL,
      tmdb_id BIGINT UNSIGNED NULL,
      tmdb_media_type VARCHAR(10) NULL,
      imdb_id VARCHAR(20) NULL,

      PRIMARY KEY (watchmode_id),

      INDEX idx_tmdb_lookup (tmdb_media_type, tmdb_id),
      INDEX idx_imdb_lookup (imdb_id)
    )
    ENGINE=InnoDB
    DEFAULT CHARSET=utf8mb4
    COLLATE=utf8mb4_unicode_ci
  `;
}

// --------------------------------------------------
// CSV column helpers
// --------------------------------------------------

/**
 * Normalizes a CSV column header for alias matching.
 *
 * @param {string} header - Original CSV column header.
 * @returns {string} Lowercase header containing only ASCII letters and digits.
 */
function normalizeHeader(header) {
    return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Finds a CSV header matching one of the supported normalized aliases.
 *
 * Checks aliases in their supplied order and returns the original header
 * for the first match.
 *
 * @param {string[]} headers - Actual CSV column names.
 * @param {string[]} possibleNames - Already-normalized aliases, in priority order.
 * @returns {?string} Matching original header, or null if none is found.
 */
function findColumn(headers, possibleNames) {
    for (const name of possibleNames) {
        const match = headers.find((header) => normalizeHeader(header) === name);

        if (match) return match;
    }

    return null;
}

/**
 * Trims a CSV field and converts empty or literal null values to null.
 *
 * @param {string|null|undefined} value - Raw CSV field value.
 * @returns {?string} Trimmed string, or null for absent, blank, or case-insensitive "null" values.
 */
function cleanNullable(value) {
    const result = String(value ?? "").trim();

    if (!result || result.toLowerCase() === "null") {
        return null;
    }

    return result;
}

/**
 * Parses a digits-only identifier as a positive, safe integer.
 *
 * @param {string|number|null|undefined} value - Raw identifier to validate.
 * @param {string} fieldName - Field label used in validation errors.
 * @returns {number} Validated identifier.
 * @throws {Error} If the value contains nondigits after trimming or is
 *     outside the positive safe-integer range.
 */
function parsePositiveId(value, fieldName) {
    const text = String(value ?? "").trim();

    if (!/^\d+$/.test(text)) {
        throw new Error(`Invalid ${fieldName}: ${text}`);
    }

    const id = Number(text);

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error(`Invalid ${fieldName}: ${text}`);
    }

    return id;
}

/**
 * Normalizes a TMDB media type to the title map's storage convention.
 *
 * Removes whitespace, underscores, and hyphens, and recognizes movie,
 * television, show, and series labels according to the implemented matching
 * rules.
 *
 * @param {string|null|undefined} value - Raw media type label.
 * @returns {("movie"|"show"|null)} Normalized type, or null if unrecognized.
 */
function normalizeTmdbMediaType(value) {
    const type = String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, "");

    if (!type) return null;

    if (type.includes("movie")) return "movie";

    if (type === "tv" || type === "show" || type.includes("series") || type.includes("show")) {
        return "show";
    }

    return null;
}

/**
 * Extracts a TMDB identifier and media type from CSV values.
 *
 * Supports plain numeric IDs and prefixed forms such as movie-550 or
 * tv-1396. A recognized prefix takes precedence over the separate media
 * type column. A missing ID produces null for both fields.
 *
 * @param {string|null|undefined} rawTmdbId - Raw TMDB identifier.
 * @param {string|null|undefined} rawMediaType - Media type from a separate CSV column.
 * @returns {{tmdbId: ?number, tmdbMediaType: ("movie"|"show"|null)}} Parsed mapping fields.
 * @throws {Error} If a nonmissing TMDB identifier is invalid.
 */
function parseTmdbFields(rawTmdbId, rawMediaType) {
    const value = cleanNullable(rawTmdbId);

    if (!value) {
        return {
            tmdbId: null,
            tmdbMediaType: null
        };
    }

    // Some formats identify the type in the ID itself,
    // for example movie-550 or tv-1396.
    const prefixed = value.match(/^(movie|tv|show)[\s:/_-]+(\d+)$/i);

    const idText = prefixed ? prefixed[2] : value;

    const tmdbMediaType = normalizeTmdbMediaType(prefixed ? prefixed[1] : rawMediaType);

    return {
        tmdbId: parsePositiveId(idText, "TMDB ID"),
        tmdbMediaType
    };
}

// --------------------------------------------------
// Batched inserts
// --------------------------------------------------

/**
 * Inserts a batch of title ID mappings into the staging table.
 *
 * Uses parameterized SQL for the Watchmode ID and nullable TMDB and IMDb
 * fields. An empty batch does not issue a database query.
 *
 * @param {import("mysql2/promise").PoolConnection} connection - Active database connection.
 * @param {TitleMapping[]} rows - Validated title mappings.
 * @returns {Promise<void>} Resolves after insertion, or immediately for an empty batch.
 * @throws {Error} If the database insertion fails.
 */
async function insertBatch(connection, rows) {
    if (rows.length === 0) return;

    const placeholders = rows.map(() => "(?,?,?,?)").join(",");

    const parameters = rows.flatMap((row) => [
        row.watchmodeId,
        row.tmdbId,
        row.tmdbMediaType,
        row.imdbId
    ]);

    const sql = `
    INSERT INTO ${STAGING_TABLE}
      (watchmode_id, tmdb_id, tmdb_media_type, imdb_id)
    VALUES ${placeholders}
  `;

    await connection.execute(sql, parameters);
}

// --------------------------------------------------
// Main import
// --------------------------------------------------

/**
 * Downloads and imports the complete Watchmode title ID map.
 *
 * Authenticates with WATCHMODE_API_KEY, streams and parses CSV records,
 * identifies supported column aliases, validates identifiers, and loads
 * the staging table in batches. Requires Watchmode and TMDB ID columns;
 * individual TMDB and IMDb mappings may be absent.
 *
 * Publishes the staged dataset only after all records are processed and
 * at least one record exists. Logs mapping counts and closes database
 * resources; the source stream is destroyed when CSV processing finishes.
 *
 * @returns {Promise<void>} Resolves after import and resource cleanup complete.
 * @throws {Error} If the download, CSV parsing, validation, or database operations fail.
 */
async function importTitleMap() {
    let connection;

    try {
        console.log("Downloading Watchmode title ID map...");

        const response = await fetch(DATASET_URL, {
            headers: {
                "X-API-Key": apiKey,
                Accept: "text/csv"
            }
        });

        if (!response.ok) {
            const errorText = await response.text();

            throw new Error(
                `Watchmode download failed (${response.status}): ` + errorText.slice(0, 500)
            );
        }

        if (!response.body) {
            throw new Error("Watchmode returned an empty response body.");
        }

        connection = await pool.getConnection();

        // Ensure both tables exist.
        await connection.query(createTableSQL(LIVE_TABLE));
        await connection.query(createTableSQL(STAGING_TABLE));

        // Only clear the staging table. The live table remains untouched.
        await connection.query(`TRUNCATE TABLE ${STAGING_TABLE}`);

        const parser = parse({
            columns: true,
            bom: true,
            skip_empty_lines: true,
            trim: true
        });

        const source = Readable.fromWeb(response.body);

        source.on("error", (error) => parser.destroy(error));
        source.pipe(parser);

        let columnMap = null;
        let batch = [];

        let totalRecords = 0;
        let recordsWithTmdb = 0;
        let recordsWithoutTmdbType = 0;

        /**
         * Inserts the current buffered title mappings and clears the buffer.
         *
         * Uses the connection and batch variables captured from importTitleMap.
         * Leaves the buffer unchanged if insertion fails and does nothing if empty.
         *
         * @returns {Promise<void>} Resolves after the batch is inserted and cleared.
         * @throws {Error} If the database insertion fails.
         */
        async function flushBatch() {
            if (batch.length === 0) return;

            await insertBatch(connection, batch);
            batch = [];
        }

        console.log("Importing CSV records...");

        try {
            for await (const record of parser) {
                // Identify the CSV columns from its header.
                if (!columnMap) {
                    const headers = Object.keys(record);

                    columnMap = {
                        watchmodeId: findColumn(headers, [
                            "watchmodeid",
                            "watchmodetitleid",
                            "titleid",
                            "watchmode",
                            "id"
                        ]),

                        tmdbId: findColumn(headers, ["tmdbid", "themoviedbid", "tmdb"]),

                        tmdbMediaType: findColumn(headers, [
                            "tmdbtype",
                            "tmdbmediatype",
                            "mediatype",
                            "type"
                        ]),

                        imdbId: findColumn(headers, ["imdbid", "imdb"])
                    };

                    if (!columnMap.watchmodeId || !columnMap.tmdbId) {
                        throw new Error(
                            "Could not identify the Watchmode/TMDB columns. " +
                                `CSV headers found: ${headers.join(", ")}`
                        );
                    }

                    console.log("CSV columns identified:", columnMap);
                }

                const watchmodeId = parsePositiveId(record[columnMap.watchmodeId], "Watchmode ID");

                const tmdb = parseTmdbFields(
                    record[columnMap.tmdbId],
                    columnMap.tmdbMediaType ? record[columnMap.tmdbMediaType] : null
                );

                const imdbId = columnMap.imdbId ? cleanNullable(record[columnMap.imdbId]) : null;

                if (imdbId && imdbId.length > 20) {
                    throw new Error(`Unexpectedly long IMDb ID: ${imdbId}`);
                }

                if (tmdb.tmdbId !== null) {
                    recordsWithTmdb++;

                    if (tmdb.tmdbMediaType === null) {
                        recordsWithoutTmdbType++;
                    }
                }

                batch.push({
                    watchmodeId,
                    tmdbId: tmdb.tmdbId,
                    tmdbMediaType: tmdb.tmdbMediaType,
                    imdbId
                });

                totalRecords++;

                if (batch.length >= BATCH_SIZE) {
                    await flushBatch();
                }
            }

            await flushBatch();
        } finally {
            source.destroy();
        }

        if (totalRecords === 0) {
            throw new Error("The CSV contained no data records.");
        }

        // Replace the live table only after the full import succeeds.
        // The three renames happen as one MySQL statement.
        await connection.query(`
      RENAME TABLE
        ${LIVE_TABLE} TO ${SWAP_TABLE},
        ${STAGING_TABLE} TO ${LIVE_TABLE},
        ${SWAP_TABLE} TO ${STAGING_TABLE}
    `);

        console.log("\nWatchmode title map import successful!");
        console.log(`Total records: ${totalRecords}`);
        console.log(`Records with TMDB IDs: ${recordsWithTmdb}`);
        console.log(`Records with TMDB ID but no identifiable type: ${recordsWithoutTmdbType}`);
    } catch (error) {
        console.error("\nWatchmode title map import failed:");
        console.error(error.message);

        throw error;
    } finally {
        if (connection) connection.release();

        await pool.end();
    }
}

importTitleMap().catch(() => {
    process.exitCode = 1;
});
