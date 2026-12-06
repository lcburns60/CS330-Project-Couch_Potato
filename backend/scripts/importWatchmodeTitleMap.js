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

function normalizeHeader(header) {
    return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findColumn(headers, possibleNames) {
    for (const name of possibleNames) {
        const match = headers.find((header) => normalizeHeader(header) === name);

        if (match) return match;
    }

    return null;
}

function cleanNullable(value) {
    const result = String(value ?? "").trim();

    if (!result || result.toLowerCase() === "null") {
        return null;
    }

    return result;
}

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
