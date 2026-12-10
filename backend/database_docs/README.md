# Database

## Overview

This directory contains the schema-only initialization script for the backend's MySQL database, `authdb`. The database stores user accounts, reviews, media lists, provider mappings, SubscriptionGauge pricing, and Watchmode mapping and cache data. All 12 application tables reside in this database.

## Directory Contents

| File | Purpose |
| --- | --- |
| [`schema.sql`](schema.sql) | Creates the database and all 12 tables with their column definitions, defaults, indexes, and foreign key constraints. |
| `README.md` | Explains database initialization, table responsibilities, and maintenance precautions. |

## Database Structure

| Table | Purpose |
| --- | --- |
| `users` | User identities, password hashes, profiles, and session versions. |
| `reviews` | Reviews of TMDB titles authored by registered users. |
| `user_media` | Recently viewed titles, favorites, and watchlists. |
| `provider_id_map` | Relationships between TMDB, SubscriptionGauge, and Watchmode provider IDs. |
| `sg_plan_prices` | Imported SubscriptionGauge subscription plans and prices. |
| `sg_plan_prices_staging` | Temporary import workspace with the same table definition as `sg_plan_prices`. |
| `wm_title_id_map` | Watchmode-to-TMDB and IMDb title ID mappings. |
| `wm_title_id_map_staging` | Import workspace with the same table definition as `wm_title_id_map`. |
| `wm_title_fetches` | Fetch status and cache freshness metadata per Watchmode title and region. |
| `wm_sub_prices` | Cached subscription offers. |
| `wm_rent_prices` | Cached rental offers. |
| `wm_buy_prices` | Cached purchase offers. |

Both `reviews.user_id` and `user_media.user_id` reference `users.id` with `ON DELETE CASCADE`. The provider, title mapping, and offer relationships are maintained through application queries rather than foreign keys. The schema preserves the supplied character sets, collations, unsigned integer types, ENUM members, defaults, and index column ordering. See the [backend database schema reference](../README.md#database-schema-reference) for a column-by-column description.

## Initialize a New Database

1. Provision a compatible MySQL server and an account authorized to create the required database and tables. Configure TLS according to the server's requirements.
2. Connect to the intended server in a MySQL client. Verify that `authdb` does not exist or contains no tables.
3. Open and execute `schema.sql` in the client. Alternatively, from `backend/`, in the interactive MySQL command-line client, execute:

   ```sql
   SOURCE database/schema.sql;
   ```

   The script creates `authdb` if necessary, selects it, and creates the tables in dependency order. If database creation requires administrator access, have an administrator create the database first and execute the table statements in it with appropriate privileges.
4. Verify that the tables were created:

   ```sql
   USE authdb;
   SHOW TABLES;
   SHOW CREATE TABLE reviews;
   SHOW CREATE TABLE user_media;
   ```

5. Set `DB_NAME=authdb` and the remaining connection settings in the backend environment configuration. From `backend/`, initialize the external datasets:

   ```bash
   node scripts/importProviderMap.js
   node scripts/importWatchmodeTitleMap.js
   node scripts/importSubscriptionGaugePrices.js
   ```

   The provider mapping must be imported before SubscriptionGauge pricing. Watchmode offer caches are populated by the pricing service as needed.

See [`../config/README.md`](../config/README.md) and [`../scripts/README.md`](../scripts/README.md) for environment and import requirements.

## Safety and Maintenance

`schema.sql` is for **fresh initialization only**, not a migration or a backup of the existing database. It contains no `DROP` statements, table data, user records, or credentials. The `AUTO_INCREMENT` column attributes are retained, but the live table-level counter values are intentionally omitted so newly initialized tables receive fresh identifiers.

The table creation statements intentionally do not use `IF NOT EXISTS`: an existing table should be treated as an initialization conflict, not silently accepted as a matching schema. MySQL DDL statements can commit independently, so an interrupted initialization may leave a partially created database. Inspect the result and resolve any failures before continuing. Do not delete or overwrite an existing database to resolve an initialization conflict.

Use a separate migration for future schema changes to an existing installation. Back up the database before applying migrations or destructive maintenance, verify the target server, and preserve constraints and character sets unless a deliberate migration changes them. Keep the schema and backend documentation synchronized with the deployed definitions. Do not commit data-bearing exports, database passwords, or private API credentials.
