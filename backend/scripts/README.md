# Backend Scripts

The `backend/scripts/` directory contains standalone Node.js utilities used to initialize and maintain the database tables that support streaming availability and title pricing. These scripts import provider and title identifier mappings, update subscription plan prices, remove expired Watchmode cache records, and manually verify the title pricing service.

Unlike the Express routes, these scripts are executed directly from the command line rather than in response to frontend HTTP requests. They do not require the Express server to be running.

## Directory Contents

| File | Purpose |
| --- | --- |
| [`cleanupWatchmodeCache.js`](./cleanupWatchmodeCache.js) | Deletes Watchmode pricing and fetch-tracking records that exceed the configured retention period. |
| [`importProviderMap.js`](./importProviderMap.js) | Imports the TMDB, Watchmode (WM), and SubscriptionGauge (SG) provider mapping CSV into MySQL. |
| [`importSubscriptionGaugePrices.js`](./importSubscriptionGaugePrices.js) | Downloads and imports streaming subscription plan prices from SubscriptionGauge. |
| [`importWatchmodeTitleMap.js`](./importWatchmodeTitleMap.js) | Downloads and imports the Watchmode title identifier dataset, including TMDB and IMDb mappings. |
| [`testTitlePrices.js`](./testTitlePrices.js) | Runs a manual diagnostic of the title pricing service for a specified TMDB title. |
| `README.md` | Documents the responsibilities, usage, dependencies, and database effects of these scripts. |

## Prerequisites

- Use the Node.js version supported by the backend. The scripts use ES modules, top-level `await`, and built-in Node.js APIs such as `fetch`.
- Install the backend dependencies, including `mysql2` and `csv-parse`, using the backend package configuration.
- Configure `backend/.env` or equivalent environment variables. The scripts use the shared configuration directly or through backend database and service modules. See [`config/README.md`](../config/README.md) for the full configuration requirements. Relevant settings include `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `WATCHMODE_API_KEY`.
- Ensure the database is reachable and the configured account has permission to perform the required operations. The importers create tables and replace their contents; the staging-based importers also truncate and rename tables.
- Keep `config/DigiCertGlobalRootG2.crt.pem` available. All three importers explicitly load this CA certificate and enable server certificate verification for their MySQL connections.
- Maintain network access to Watchmode and SubscriptionGauge when running their respective download scripts.

All example commands below are intended to be run from the `backend/` directory.

## Initial Import and Execution Order

For an initial import of the mapping and pricing datasets, run:

```bash
node scripts/importProviderMap.js
node scripts/importWatchmodeTitleMap.js
node scripts/importSubscriptionGaugePrices.js
```

Run the provider mapping importer **before** the SubscriptionGauge pricing importer, because the pricing importer reads its SG service identifiers and names from `provider_id_map`. The Watchmode title mapping importer is independent of the provider mapping importer and can be run separately. All commands should complete successfully before proceeding with dependent operations.

These imports initialize or refresh their respective datasets, not the entire backend database schema. Existing cache tables and any other tables required by the pricing service must also be available before running cleanup or pricing diagnostics.

## File Descriptions

### `importProviderMap.js`

Imports the normalized provider mapping maintained in [`data/provider_id_map_normalized.csv`](../data/provider_id_map_normalized.csv). This mapping connects TMDB streaming provider identifiers to the corresponding Watchmode and SubscriptionGauge provider identifiers so the backend can associate availability information with pricing information from different sources.

```bash
node scripts/importProviderMap.js
```

**Input:** Local provider mapping CSV. See [`data/README.md`](../data/README.md) for its columns and relationship types.

**Database output:** `provider_id_map`.

The importer:

1. Reads and parses the CSV, checking that it contains records and all ten required columns.
2. Validates positive integer identifiers, required text fields, and supported source systems (`SG` and `WM`). Optional Watchmode host identifiers and notes are preserved when present.
3. Rejects duplicate combinations of TMDB provider ID, source system, and external provider ID, and rejects conflicting names for the same TMDB provider ID.
4. Creates the target table if necessary and replaces its records using parameterized SQL within a transaction.
5. Commits the replacement and reports the total number of mappings and counts by source system.

If replacement fails after the transaction begins, the script rolls back the transaction rather than leaving the mapping table partially populated. Relationship type and confidence are preserved as required text fields; this importer does not enforce a fixed list of their allowed values.

Run this script after changing the normalized provider mapping CSV or when initializing a new database. It does not download provider mappings from an external API.

### `importWatchmodeTitleMap.js`

Downloads the Watchmode title ID dataset and imports mappings between Watchmode, TMDB, and IMDb titles. Unlike the provider mapping script, which identifies streaming services, this script identifies individual movies and television shows across different databases.

```bash
node scripts/importWatchmodeTitleMap.js
```

**Input:** `https://api.watchmode.com/datasets/title_id_map.csv`, authenticated using `WATCHMODE_API_KEY` in the `X-API-Key` request header.

**Database tables:**

| Table | Purpose |
| --- | --- |
| `wm_title_id_map` | Published title mappings. |
| `wm_title_id_map_staging` | Temporary working dataset populated during import; retains the previous live dataset after a successful swap. |
| `wm_title_id_map_swap` | Intermediate table name used during the atomic rename operation. |

The importer streams the CSV rather than loading the complete dataset into memory. It recognizes supported CSV header aliases, validates title identifiers, and inserts records into the staging table in batches of up to 500.

| Stored field | Description |
| --- | --- |
| `watchmode_id` | Required Watchmode title ID and primary key. |
| `tmdb_id` | TMDB title ID, or `NULL` if unavailable. |
| `tmdb_media_type` | Normalized media type (`movie` or `show`), or `NULL` if unavailable or unrecognized. |
| `imdb_id` | IMDb title identifier, or `NULL` if unavailable. |

TMDB IDs may be plain numeric values or prefixed values such as `movie-550` and `tv-1396`. The prefix takes precedence over a separate media type column. Note that the mapping table stores television titles as `show`, rather than the `tv` convention used by the frontend and TMDB API.

Once the complete nonempty dataset has been imported successfully, the script publishes it with a single MySQL `RENAME TABLE` statement. An unsuccessful download, parse, or staging insert does not replace the live dataset. The script reports total records, records with TMDB IDs, and records with a TMDB ID but no identifiable media type.

Run this script when initializing or refreshing the cross-provider title mapping dataset. It does not retrieve individual title offers or subscription plan prices.

### `importSubscriptionGaugePrices.js`

Downloads the SubscriptionGauge feed and imports general streaming subscription plan prices. These records describe provider-level subscriptions, not individual movie or television rental or purchase prices.

```bash
node scripts/importSubscriptionGaugePrices.js
```

**Input:** `https://subscriptiongauge.com/llms.txt` (plain-text feed, requested with a 30-second timeout), and the existing `SG` entries in `provider_id_map`.

**Database tables:**

| Table | Purpose |
| --- | --- |
| `sg_plan_prices` | Published subscription plan price records. |
| `sg_plan_prices_staging` | Working dataset used during import; retains the previous live dataset after a successful swap. |
| `sg_plan_prices_swap` | Intermediate table name used during the atomic rename operation. |

The importer filters the feed to the `streaming-video` category and matches service names against the SG provider mappings using case- and punctuation-insensitive normalization. Every mapped SG service must have a corresponding feed entry; a missing service causes the import to fail rather than silently omitting its prices.

The script extracts supported USD monthly and annual billing options, producing a separate row for each service, plan, and billing interval. It preserves the original price, billing interval, source URL, SubscriptionGauge service URL, raw plan text, dataset update date, verification status (`checked` or `pending`), and verification date when available.

For comparison, the script calculates a monthly equivalent:

- Monthly billing: monthly equivalent equals the monthly price.
- Annual billing: monthly equivalent equals the annual price divided by 12.

Prices are stored to two decimal places and monthly equivalents to four decimal places. A monthly equivalent is a comparison value, not an indication that an annual subscription can be purchased at that monthly amount.

The script generates the price records before clearing the staging table, inserts them in batches of up to 250, and publishes the dataset using a single `RENAME TABLE` statement after all inserts succeed. It reports matched services, total price records, monthly and annual options, pending verification counts, and the dataset update date.

For long-term operation, this script is intended to run daily to refresh subscription prices. The script itself does not implement scheduling.

### `cleanupWatchmodeCache.js`

Removes expired Watchmode pricing records and associated title-fetch tracking entries from the database. The 29-day retention threshold is intended to keep cached Watchmode data within the free-plan retention limits assumed by the implementation.

```bash
node scripts/cleanupWatchmodeCache.js
```

| Table | Deletion condition |
| --- | --- |
| `wm_sub_prices` | `fetched_at` is older than 29 days. |
| `wm_rent_prices` | `fetched_at` is older than 29 days. |
| `wm_buy_prices` | `fetched_at` is older than 29 days. |
| `wm_title_fetches` | `last_success_at` is older than 29 days, or, if no successful fetch is recorded, `last_attempt_at` is older than 29 days. |

The cutoff is calculated using the database's `UTC_TIMESTAMP()`. Records exactly at the cutoff are not deleted by the strict less-than comparison. The script uses the shared backend database pool and reports the number of deleted rows from each table.

The deletions are executed sequentially and are not enclosed in a single transaction. If a later deletion fails, earlier successful deletions are not rolled back. This script does not contact Watchmode or modify the provider mappings, title mappings, or SubscriptionGauge price tables.

For long-term operation, this script is intended to run daily. No scheduler is implemented within the script.

### `testTitlePrices.js`

Provides a command-line diagnostic for [`services/titlePrices.js`](../services/titlePrices.js). It calls `getTitlePrices(tmdbId, mediaType)` directly and prints the returned result as formatted JSON, allowing developers to inspect pricing results without sending an HTTP request through the Express API or using the frontend.

```bash
# Use the default title ID and media type.
node scripts/testTitlePrices.js

# Request pricing for a specific movie.
node scripts/testTitlePrices.js 550 movie

# Request pricing for a television title.
node scripts/testTitlePrices.js 1396 show
```

| Argument | Default | Description |
| --- | --- | --- |
| `tmdbId` | `550` | TMDB title identifier, converted to a number. |
| `mediaType` | `movie` | Media type passed to the pricing service, such as `movie` or `show`. |

The script does not independently validate the arguments or assert expected results. It is a manual diagnostic, not an automated unit test. It uses the configured database and the actual pricing service, so it should not be assumed to be read-only or isolated from external API usage. Its precise downstream effects depend on the service implementation.

## Database Consistency and Maintenance

| Script | Database operation | Failure handling |
| --- | --- | --- |
| `importProviderMap.js` | Replaces provider mappings within a transaction. | Rolls back an active transaction on failure. |
| `importWatchmodeTitleMap.js` | Loads a staging table and atomically swaps table names. | Preserves the live dataset if import fails before publication. |
| `importSubscriptionGaugePrices.js` | Loads a staging table and atomically swaps table names. | Preserves the live dataset if import fails before publication. |
| `cleanupWatchmodeCache.js` | Sequentially deletes expired rows. | Reports failures; earlier deletions may already have completed. |
| `testTitlePrices.js` | Delegates operations to the pricing service. | Reports errors from the service. |

The staging tables are persistent database tables, not connection-local temporary tables. After a successful swap, the previous live dataset remains under the staging name until a subsequent import truncates it. This is not a permanent backup mechanism.

Avoid overlapping executions of the same importer because each staging-based importer uses fixed table names. Verify the target database before executing any script, particularly when using production credentials. Use an isolated database for development and destructive-operation testing whenever possible.

Each script reports its results or errors through the console, uses a nonzero exit code on failure, and includes database resource cleanup. If an import fails, inspect its error output and resolve the configuration, connectivity, source format, validation, or database issue before retrying.

## Related Directories

- [`config/`](../config/) — environment configuration, database connection pool, and CA certificate.
- [`data/`](../data/) — normalized provider mapping CSV used by the provider importer.
- [`services/`](../services/) — application logic for retrieving and processing title pricing and related data.
- [`routes/`](../routes/) — HTTP endpoints that expose backend functionality to the frontend.

Keep this README updated whenever a script is added, its input data or database tables change, or its execution requirements are modified.
