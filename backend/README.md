# Backend

## Overview

This directory contains the Node.js and Express backend for the movie and television discovery application. It provides the HTTP API used by the frontend, manages user accounts and authentication, stores reviews and personal media lists, and retrieves media information, streaming availability, and pricing from external data sources.

The backend centralizes external API credentials, database access, request validation, and application logic so that the frontend does not need direct access to the database or private API credentials. MySQL is used for persistent application data and pricing datasets, all stored in the `authdb` database. The backend is configured to support both local development and deployment to Azure App Service with Azure Database for MySQL.

## Directory Contents

| File or directory | Purpose |
| --- | --- |
| [`config/`](config/README.md) | Environment variable loading and validation, MySQL connection pooling, authentication cookie settings, and a database CA certificate. |
| [`database/`](database/README.md) | Schema-only initialization SQL for all 12 `authdb` tables and provisioning instructions. |
| [`data/`](data/README.md) | Normalized provider ID mappings between TMDB, Watchmode, and SubscriptionGauge. |
| [`middleware/`](middleware/README.md) | Authentication middleware that validates JWTs and verifies current account sessions. |
| [`routes/`](routes/README.md) | Express route handlers defining the HTTP API, validating incoming requests, and producing responses. |
| [`scripts/`](scripts/README.md) | Standalone utilities for importing pricing datasets, cleaning expired cache records, and diagnosing title pricing. |
| [`services/`](services/README.md) | Shared application logic for account transactions, avatars, sessions, TMDB requests, provider availability, and pricing. |
| [`tests/`](tests/README.md) | Automated backend tests using Vitest and Supertest. |
| [`tests/helpers/`](tests/helpers/README.md) | Reusable authentication fixtures, test setup, pricing fixtures, and simulated database operations. |
| [`app.js`](app.js) | Constructs and exports the Express application, registers middleware and routers, and defines global error handling. Does not start a network listener. |
| [`server.js`](server.js) | Application entry point that starts the Express server on the configured port. |
| [`.env.example`](.env.example) | Template for local environment variables. Copy to `.env` and supply actual values. |
| [`package.json`](package.json) | Runtime requirements, dependencies, package metadata, and npm commands. |
| [`package-lock.json`](package-lock.json) | Locked dependency versions used for reproducible installations with `npm ci`. |
| `README.md` | Backend overview, setup, API entry points, and maintenance instructions. |

## Application Architecture

The application separates HTTP request handling, reusable application logic, configuration, and persistent data access. The typical request flow is:

```mermaid
flowchart TD
    F[Frontend] --> A[Express application: app.js]
    A --> M[CORS, JSON parsing, cookies and logging]
    M --> R[Route handlers]
    R -->|Protected endpoints| H[Authentication middleware]
    H --> D[(MySQL: authdb)]
    R --> S[Service modules]
    R --> D
    S --> D
    S --> T[TMDB API]
    S --> W[Watchmode API]
    I[Standalone import scripts] --> D
    P[Provider mapping CSV] --> I
    G[SubscriptionGauge feed] --> I
    W -->|Title mapping dataset| I
```

Not every request uses every layer. Some route handlers query MySQL directly, while more complex operations are delegated to service modules. Authentication middleware runs on protected endpoints rather than globally. Configuration modules supply environment settings and the shared connection pool to the applicable components.

`server.js` is responsible only for starting the server. Keeping the Express application in `app.js` allows the test suite to import it and exercise HTTP endpoints through Supertest without starting the normal server entry point.

## Technologies and Dependencies

| Technology or package | Purpose |
| --- | --- |
| Node.js 24 or newer | JavaScript runtime; the backend uses ES modules (`import` and `export`). |
| Express 5 | HTTP routing, middleware, request parsing, and responses. |
| `mysql2` | Promise-based MySQL connections and queries. |
| `jsonwebtoken`, `bcryptjs` | JWT creation and verification, password hashing and verification. |
| `cookie-parser`, `cors`, `tldts` | Cookie parsing, cross-origin requests, and domain-aware cookie configuration. |
| `express-rate-limit` | Limits repeated authentication and password-sensitive requests. |
| `sharp` | Validates and processes profile images. |
| `@watchmode/api-client` | Retrieves Watchmode title source information. |
| `csv-parse` | Parses provider and title mapping datasets. |
| Vitest, Supertest | Automated tests and HTTP endpoint testing. |

See `package.json` and `package-lock.json` for exact dependency requirements and resolved versions.

## Local Development Setup

All commands in this document are intended to be executed from `backend/`, unless otherwise specified.

### 1. Install dependencies

From the repository root:

```bash
cd backend
npm ci
```

Use Node.js 24 or newer, as required by `package.json`. The lockfile should be kept in version control. Use `npm install` when intentionally changing dependencies and commit the corresponding lockfile changes.

### 2. Configure environment variables

Copy `.env.example` to `.env`:

```bash
# macOS / Linux / Git Bash
cp .env.example .env
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

Populate the file with the correct database connection details, API credentials, and application URLs. Generate a unique JWT signing secret, for example:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Store the generated value in `JWT_SECRET`. Never commit `.env`, real credentials, or generated secrets to the repository.

### Environment variables

The following 12 variables are required by `config/env.js`. Missing or whitespace-only values cause configuration initialization to fail. `PORT` and `DB_PORT` must be positive integers; the configuration module does not supply fallback values.

| Variable | Purpose | Example / guidance |
| --- | --- | --- |
| `NODE_ENV` | Execution environment. | `development` locally; `production` for deployment; `test` for tests. |
| `PORT` | HTTP listening port. | `5175` locally. |
| `FRONTEND_URL` | Allowed frontend origin and cookie configuration input. | `http://localhost:5173` |
| `BACKEND_URL` | Backend URL used for cookie and account-origin configuration. | `http://localhost:5175` |
| `JWT_SECRET` | Secret used to sign and verify authentication tokens. | Generate a private random value. |
| `DB_HOST` | MySQL server hostname. | Azure MySQL hostname or a compatible development database host. |
| `DB_USER` | MySQL account name. | Database-specific. |
| `DB_PASSWORD` | MySQL account password. | Database-specific. |
| `DB_NAME` | Database containing the application tables. | `authdb` (the current application database). |
| `DB_PORT` | MySQL server port. | `3306` |
| `TMDB_READ_ACCESS_TOKEN` | Bearer credential for TMDB API requests. | Obtain from the TMDB account settings. |
| `WATCHMODE_API_KEY` | Watchmode API and title dataset credential. | Obtain from the Watchmode account settings. |

TMDB requests authenticate using `TMDB_READ_ACCESS_TOKEN`. Configuration may also be provided directly by the hosting environment; a local `.env` file is not required in that case.

See [config/README.md](config/README.md) for configuration and cookie details.

### 3. Prepare the database

The backend requires a reachable MySQL database with the application schema already provisioned. The connection pool uses TLS with server certificate verification. The database connection check performed during initialization logs connection failures but does not stop the HTTP listener from starting.

For a fresh installation, run [`database/schema.sql`](database/schema.sql) against the intended MySQL server using an authorized SQL client. The script creates `authdb` if necessary and creates all 12 tables in dependency order, with `users` before its dependent tables. Use a new, empty database only; do not run it as a migration against an existing installation. See [database/README.md](database/README.md) for execution instructions, privileges, and safety considerations. If the hosting account cannot create databases, have an administrator provision `authdb` and execute the table definitions in that database.

The deployed application uses one database, `authdb`, containing exactly 12 tables: ten operational tables and two import staging tables. Set `DB_NAME=authdb` when connecting to this database. No separate database is required for pricing, account data, or external provider mappings.

| Table | Purpose |
| --- | --- |
| `users` | User identities, password hashes, session versions, biographies, and profile images. |
| `reviews` | User-submitted reviews associated with movie or television titles. |
| `user_media` | Recently viewed titles, favorites, and watchlist entries. |
| `provider_id_map` | Cross-source streaming provider identifiers. |
| `sg_plan_prices` | Imported SubscriptionGauge subscription pricing and verification metadata. |
| `sg_plan_prices_staging` | Working table for SubscriptionGauge imports; has the same structure as the live pricing table. |
| `wm_title_id_map` | Mapping from TMDB titles to Watchmode identifiers. |
| `wm_title_id_map_staging` | Working table for Watchmode title mapping imports; has the same structure as the live mapping table. |
| `wm_title_fetches` | Watchmode fetch attempts, successful snapshot timestamps, and status information. |
| `wm_sub_prices` | Cached Watchmode subscription offers. |
| `wm_rent_prices` | Cached Watchmode rental offers. |
| `wm_buy_prices` | Cached Watchmode purchase offers. |

The three import utilities create their own dataset tables, including the necessary staging tables where applicable. They do not create the user, review, media-list, or Watchmode cache schemas. See [Database Schema Reference](#database-schema-reference) for the documented structure of all 12 tables.

The schema file provisions empty tables only. Import the datasets in the next step before using the pricing service. Existing deployments must use an appropriate migration if schema changes are required.

### 4. Import pricing datasets

After provisioning the application database, or when refreshing pricing datasets in `authdb`, run the following against the intended database:

```bash
node scripts/importProviderMap.js
node scripts/importWatchmodeTitleMap.js
node scripts/importSubscriptionGaugePrices.js
```

The provider mapping import must succeed before importing SubscriptionGauge prices because the latter reads provider identifiers from `provider_id_map`. The Watchmode title mapping import is independent of that order. Confirm that the application and cache tables also exist before using the pricing endpoint.

These scripts modify database contents. Verify the target database and permissions before executing them; the importers require database creation and modification privileges appropriate to their operations. The three importers explicitly use the included DigiCert CA certificate for their database connections. See [scripts/README.md](scripts/README.md) for requirements and failure recovery.

### 5. Start the server

```bash
# Normal startup
npm start

# Alternatively, restart automatically when watched files change
npm run dev
```

With the example configuration, the backend listens on `http://localhost:5175`. Configure the frontend's backend API base URL to match the server's actual URL and enable credentials for authenticated cross-origin requests.

Verify that the server responds:

```bash
curl http://localhost:5175/health
```

Expected response with `NODE_ENV=development`:

```json
{"ok":true,"env":"development"}
```

The health endpoint does not query the database or external APIs. A successful health response confirms HTTP availability, not full application readiness.

## HTTP API

`app.js` registers six routers and a health endpoint. The table below uses their actual mounted URLs rather than the relative paths documented in the individual route modules.

| Mount path | Router | Purpose | Authentication |
| --- | --- | --- | --- |
| `/health` | `app.js` | Server liveness. | Not required. |
| `/auth` | `routes/auth.js` | Registration, login, session verification, and logout. | Session verification requires authentication; other endpoints do not. |
| `/account` | `routes/account.js` | Profile, avatar, username, password, data deletion, and account deletion. | Required for all routes. |
| `/reviews` | `routes/reviews.js` | Read, submit, list personal reviews, and delete reviews. | Public title review retrieval; authentication for personal operations. |
| `/api/title-prices` | `routes/titlePrices.js` | US title availability and pricing. | Not required. |
| `/api/tmdb` | `routes/tmdbRoutes.js` | Validated access to supported TMDB resources. | Not required. |
| `/user-media` | `routes/userMedia.js` | Recently viewed history, favorites, watchlists, and membership. | Required for all routes. |

### Endpoint reference

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Check server liveness. |
| POST | `/auth/register` | Create a user account. |
| POST | `/auth/login` | Authenticate and set the session cookie. |
| GET | `/auth/test` | Verify the current session. |
| POST | `/auth/logout` | Clear the authentication cookie. |
| GET | `/account/profile` | Retrieve the current user's profile. |
| PATCH | `/account/profile` | Update the biography. |
| PUT | `/account/avatar` | Set the profile image. |
| DELETE | `/account/avatar` | Remove the profile image. |
| PATCH | `/account/username` | Change the username. |
| PATCH | `/account/password` | Change the password and invalidate old sessions. |
| DELETE | `/account/data` | Delete personal application data without deleting the account. |
| DELETE | `/account` | Delete the current user's account. |
| GET | `/reviews` | Retrieve reviews for a specified title. |
| POST | `/reviews` | Submit a review. |
| GET | `/reviews/mine` | Retrieve the authenticated user's reviews. |
| DELETE | `/reviews/:id` | Delete an owned review. |
| GET | `/api/title-prices/:mediaType/:tmdbId` | Resolve pricing and availability. |
| GET | `/api/tmdb/{*path}` | Retrieve a supported TMDB resource. |
| GET | `/user-media/recent` | Retrieve viewing history. |
| POST | `/user-media/recent` | Record a viewed title. |
| GET | `/user-media/lists/:listType` | Retrieve a saved list. |
| GET | `/user-media/membership/:mediaType/:mediaId` | Check membership in saved lists. |
| PUT | `/user-media/lists/:listType/:mediaType/:mediaId` | Add a title to a saved list. |
| DELETE | `/user-media/lists/:listType/:mediaType/:mediaId` | Remove a title from a saved list. |

The application exposes 24 router endpoints plus the health endpoint. For request bodies, response structures, query parameters, status codes, and route-specific validation, see [routes/README.md](routes/README.md).

**Media type convention:** the TMDB API resource paths and user media/review interfaces use `movie` and `tv`. The current pricing service instead accepts `movie` and `show`, and internally translates `show` to the TMDB `tv` path. The pricing router passes the path parameter directly to that service, so use `/api/title-prices/show/1396` for a television title. Use `show` for television titles when calling the pricing endpoint or the standalone pricing diagnostic; use `tv` for TMDB resource paths, reviews, and user media. The pricing route documentation uses `show` to match the service contract.

### Example public API requests

```bash
curl "http://localhost:5175/api/tmdb/movie/popular?page=1"
curl "http://localhost:5175/api/title-prices/movie/550"
curl "http://localhost:5175/api/title-prices/show/1396"
```

Pricing requests may update Watchmode cache records and consume external API quota. They are not guaranteed to be read-only database operations.

## Authentication and Request Handling

Passwords are hashed using bcrypt before storage. Successful authentication issues a signed HS256 JWT in an HTTP-only cookie named `token`. The token and cookie expire after one hour. Protected endpoints validate the token and verify the user's current session version in MySQL; changing a password invalidates older tokens.

CORS permits the configured frontend origin and credentialed requests. Frontend requests that require authentication must include credentials. Cookie settings are selected using the configured frontend and backend domains: differing domains use `Secure`, `SameSite=None`, and `Partitioned`; matching domains use `SameSite=Lax` with `secure: false` in the current implementation. Review cookie settings for the actual HTTPS deployment topology before production use.

The account router also rejects state-changing browser requests with an untrusted `Origin` header. Login and registration share a limiter of 20 attempts per IP per 15 minutes. Password-sensitive account operations have a separate shared limiter with the same threshold. These mechanisms supplement, rather than replace, endpoint-level authorization and input validation.

Global request handling includes JSON body parsing, cookie parsing, request logging outside test mode, JSON 404 responses, and centralized error handling. Invalid JSON returns HTTP 400; oversized request bodies return HTTP 413 (the current default JSON limit is 100 KiB); unexpected application errors return a generic HTTP 500 response while details are logged on the server.

## External APIs and Title Pricing

The backend combines the following sources rather than relying on one provider for all media and pricing information:

| Source | Backend responsibility |
| --- | --- |
| TMDB (The Movie Database) | Media discovery, searches, title metadata, and US streaming provider availability. |
| SubscriptionGauge | Subscription plan prices imported into MySQL, including billing intervals and verification information. |
| Watchmode | Title ID mapping, rental and purchase offers, and subscription pricing when applicable SubscriptionGauge pricing is unavailable. |

The TMDB service centralizes credential management, supported resource and query parameter validation, and external request scheduling. It targets 40 requests per second per backend process, with at most 32 in-flight requests and 200 pending requests. This is not a distributed rate limiter across multiple application instances.

The title pricing service uses TMDB to determine which providers offer a title in the US market, matches identifiers through the provider mapping dataset, and resolves pricing from the appropriate data source. SubscriptionGauge prices are read from imported database records rather than retrieved live during each title request.

Watchmode prices are cached in MySQL. Successful snapshots are fresh for seven days, can be used as stale fallback data for up to 29 days, and are refreshed on demand when required. Failed refresh attempts have a 30-minute retry cooldown. The service uses per-title/region refresh coordination to avoid duplicate concurrent refreshes. A missing price is not equivalent to a zero-dollar offer, and unavailable pricing can be reported separately from known provider availability.

See [services/README.md](services/README.md) for implementation details and [data/README.md](data/README.md) for provider mapping conventions.

## Database Schema Reference

All 12 tables are in `authdb`. The reference is based on the supplied `SHOW CREATE TABLE` definitions. The complete executable definitions are in [`database/schema.sql`](database/schema.sql). Integer display widths are retained in the SQL file; they do not define integer storage capacity. All tables use InnoDB. The `users`, `reviews`, and `user_media` tables default to `latin1` (the `users.bio` column explicitly uses `utf8mb4`); the other nine tables use `utf8mb4` with `utf8mb4_unicode_ci`.

### Account and user content tables

#### `users`

Stores registered accounts and profile information. Authentication and account operations use this table to verify identity and session validity.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `id` | `INT(11)` | No | `AUTO_INCREMENT` | User identifier. |
| `email` | `VARCHAR(255)` | No | — | Unique email address. |
| `username` | `VARCHAR(255)` | No | — | Unique username. |
| `password_hash` | `VARCHAR(255)` | No | — | Hashed password; never store plaintext passwords. |
| `created_at` | `TIMESTAMP` | Yes | `CURRENT_TIMESTAMP` | Account creation timestamp. |
| `bio` | `VARCHAR(500)` | No | `''`; `utf8mb4` column | Profile biography. |
| `profile_image` | `BLOB` | Yes | `NULL` (implicit) | Binary profile image (JPEG processed by the avatar service). |
| `session_version` | `INT(10) UNSIGNED` | No | `'0'` | Version used to invalidate older authentication tokens. |

**Indexes:** `PRIMARY KEY (id)`; `UNIQUE KEY email (email)`; `UNIQUE KEY username (username)`.

#### `reviews`

Stores reviews written by registered users for TMDB titles.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `id` | `INT(11)` | No | `AUTO_INCREMENT` | Review identifier. |
| `user_id` | `INT(11)` | No | — | ID of the author in `users`. |
| `media_type` | `ENUM('movie','tv')` | No | — | Media category (`movie` or `tv` in the review API). |
| `media_id` | `INT(10) UNSIGNED` | No | — | TMDB title identifier. |
| `title` | `VARCHAR(150)` | No | — | Review heading. |
| `rating` | `TINYINT(4)` | No | — | User rating. |
| `body` | `TEXT` | No | — | Review text. |
| `created_at` | `TIMESTAMP` | No | `CURRENT_TIMESTAMP` | Creation timestamp. |
| `media_title` | `VARCHAR(255)` | Yes | `NULL` | Stored title name. |

**Indexes:** `PRIMARY KEY (id)`; `KEY idx_reviews_media (media_type,media_id)`; `KEY user_id (user_id)`.

**Foreign key:** `CONSTRAINT reviews_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE`. Deleting a user automatically deletes the associated reviews.

#### `user_media`

Stores a user’s recently viewed titles and saved media lists. The application keeps up to 50 recently viewed titles per user.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `user_id` | `INT(11)` | No | — | Owner ID in `users`. |
| `media_type` | `ENUM('movie','tv')` | No | — | TMDB media category (`movie` or `tv`). |
| `media_id` | `INT(10) UNSIGNED` | No | — | TMDB title identifier. |
| `list_type` | `ENUM('recent','favorite','watchlist')` | No | — | List category (`recent`, `favorite`, or `watchlist` in application code). |
| `updated_at` | `DATETIME(6)` | No | `CURRENT_TIMESTAMP(6)` | Timestamp used for list and viewing-history ordering. |

**Indexes:** `PRIMARY KEY (user_id,media_type,media_id,list_type)`; `KEY idx_user_media_recent (user_id,list_type,updated_at)`.

**Foreign key:** `CONSTRAINT user_media_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE`. Deleting a user automatically deletes the associated media-list entries.

### Provider mapping and SubscriptionGauge tables

#### `provider_id_map`

Maps TMDB provider IDs to SubscriptionGauge (`SG`) and Watchmode (`WM`) IDs. Relationship types and confidence metadata distinguish direct matches from bundles, channels, and other variants.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `tmdb_provider_id` | `INT(10) UNSIGNED` | No | — | TMDB provider identifier. |
| `tmdb_provider_name` | `VARCHAR(200)` | No | — | TMDB provider name. |
| `source_system` | `ENUM('SG','WM')` | No | — | External source (`SG` or `WM`). |
| `external_provider_id` | `INT(10) UNSIGNED` | No | — | Provider ID in the external source. |
| `external_provider_name` | `VARCHAR(200)` | No | — | Provider name in the external source. |
| `wm_host_source_id` | `INT(10) UNSIGNED` | Yes | `NULL` | Watchmode host provider identifier, when applicable. |
| `wm_host_source_name` | `VARCHAR(200)` | Yes | `NULL` | Watchmode host provider name, when applicable. |
| `relationship_type` | `VARCHAR(40)` | No | — | Type of mapping relationship. |
| `confidence` | `VARCHAR(30)` | No | — | Mapping confidence. |
| `notes` | `TEXT` | Yes | `NULL` (implicit) | Additional mapping information. |

**Indexes:** `PRIMARY KEY (tmdb_provider_id,source_system,external_provider_id)`; `KEY idx_external_provider (source_system,external_provider_id)`.

#### `sg_plan_prices` and `sg_plan_prices_staging`

Store imported SubscriptionGauge subscription plans. Both tables have the same schema; the staging table is populated during imports before the atomic name swap publishes the new dataset.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `plan_price_id` | `BIGINT(20) UNSIGNED` | No | `AUTO_INCREMENT` | Plan price record identifier. |
| `sg_service_id` | `INT(10) UNSIGNED` | No | — | SubscriptionGauge service identifier. |
| `service_name` | `VARCHAR(200)` | No | — | Service name. |
| `plan_name` | `VARCHAR(191)` | No | — | Subscription plan name. |
| `price` | `DECIMAL(10,2)` | No | — | Price for the stated billing interval. |
| `currency` | `CHAR(3)` | No | `'USD'` | Currency code. |
| `billing_interval_unit` | `ENUM('month','year')` | No | — | Billing interval (`month` or `year` in importer). |
| `monthly_equivalent` | `DECIMAL(10,4)` | No | — | Price normalized to a monthly equivalent. |
| `verification_status` | `ENUM('checked','pending')` | No | — | Verification state (`checked` or `pending` in importer). |
| `price_checked_date` | `DATE` | Yes | `NULL` | Date price was checked, if available. |
| `dataset_updated` | `DATE` | No | — | Dataset update date. |
| `source_url` | `VARCHAR(1000)` | No | — | Source of pricing information. |
| `service_url` | `VARCHAR(1000)` | No | — | Service URL. |
| `raw_plan_text` | `TEXT` | No | — | Original plan description. |
| `created_at` | `TIMESTAMP` | Yes | `CURRENT_TIMESTAMP` | Record creation timestamp. |
| `updated_at` | `TIMESTAMP` | Yes | `CURRENT_TIMESTAMP`; on update `CURRENT_TIMESTAMP` | Record update timestamp. |

**Indexes:** `PRIMARY KEY (plan_price_id)`; `UNIQUE KEY uq_sg_plan_billing (sg_service_id,plan_name,billing_interval_unit)`; `KEY idx_sg_service (sg_service_id)`; `KEY idx_sg_service_name (service_name)`.

### Watchmode mapping and cache tables

#### `wm_title_id_map` and `wm_title_id_map_staging`

Map Watchmode title IDs to TMDB and IMDb IDs. Both tables have the same schema; the staging table supports replacement imports without exposing partially loaded data.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `watchmode_id` | `BIGINT(20) UNSIGNED` | No | — | Watchmode title identifier. |
| `tmdb_id` | `BIGINT(20) UNSIGNED` | Yes | `NULL` | Corresponding TMDB title identifier, if available. |
| `tmdb_media_type` | `VARCHAR(10)` | Yes | `NULL` | TMDB mapping category in Watchmode conventions (the pricing service looks up `movie` or `show`). |
| `imdb_id` | `VARCHAR(20)` | Yes | `NULL` | Corresponding IMDb identifier, if available. |

**Indexes:** `PRIMARY KEY (watchmode_id)`; `KEY idx_tmdb_lookup (tmdb_media_type,tmdb_id)`; `KEY idx_imdb_lookup (imdb_id)`.

#### `wm_title_fetches`

Records fetch status for a Watchmode title and region, supporting cache freshness, retries, and successful snapshot tracking.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `watchmode_id` | `BIGINT(20) UNSIGNED` | No | — | Watchmode title identifier. |
| `region` | `CHAR(2)` | No | `'US'` | Region code (`US` for current pricing service). |
| `last_attempt_at` | `DATETIME` | Yes | `NULL` | Timestamp of the latest fetch attempt. |
| `last_success_at` | `DATETIME` | Yes | `NULL` | Timestamp of the latest successful snapshot. |
| `fetch_status` | `ENUM('never','success','failed')` | No | `'never'` | Fetch state (`never`, `success`, or `failed` used by the service). |
| `source_count` | `INT(10) UNSIGNED` | Yes | `NULL` | Number of source records reported for a fetch. |
| `sub_count` | `INT(10) UNSIGNED` | Yes | `NULL` | Number of subscription offers. |
| `rent_count` | `INT(10) UNSIGNED` | Yes | `NULL` | Number of rental offers. |
| `buy_count` | `INT(10) UNSIGNED` | Yes | `NULL` | Number of purchase offers. |
| `error_message` | `TEXT` | Yes | `NULL` (implicit) | Fetch error details, when available. |

**Indexes:** `PRIMARY KEY (watchmode_id,region)`; `KEY idx_fetch_status (fetch_status,last_success_at)`.

#### `wm_sub_prices`, `wm_rent_prices`, and `wm_buy_prices`

Store cached subscription, rental, and purchase offers, respectively. All three tables share the same column structure. Keeping the original source record makes it possible to inspect or reprocess normalized offers.

| Column | MySQL type | Nullable | Default / attributes | Purpose |
| --- | --- | --- | --- | --- |
| `offer_id` | `BIGINT(20) UNSIGNED` | No | `AUTO_INCREMENT` | Cached offer identifier. |
| `watchmode_id` | `BIGINT(20) UNSIGNED` | No | — | Watchmode title identifier. |
| `wm_source_id` | `INT(10) UNSIGNED` | No | — | Watchmode provider/source identifier. |
| `source_name` | `VARCHAR(200)` | No | — | Provider/source name. |
| `region` | `CHAR(2)` | No | `'US'` | Offer region code. |
| `offer_type` | `VARCHAR(12)` | No | `'sub'` / `'rent'` / `'buy'` (by table) | Offer type returned by the source. |
| `offer_format` | `VARCHAR(100)` | Yes | `NULL` | Offer format or quality, if available. |
| `price` | `DECIMAL(10,2)` | Yes | `NULL` | Normalized price; NULL means unknown, not free. |
| `raw_price` | `VARCHAR(100)` | Yes | `NULL` | Original price representation. |
| `currency` | `CHAR(3)` | Yes | `NULL` | Currency code, when available. |
| `web_url` | `TEXT` | Yes | `NULL` (implicit) | Provider offer URL. |
| `raw_source` | `JSON` | No | — | Original Watchmode source record. |
| `fetched_at` | `DATETIME` | No | — | Timestamp at which the offer was retrieved. |

**Indexes:** Each table has `PRIMARY KEY (offer_id)` and a non-unique index on `(watchmode_id, region, wm_source_id)` named `idx_sub_title`, `idx_rent_title`, or `idx_buy_title`, respectively.

### Logical data relationships

```mermaid
erDiagram
    users ||--o{ reviews : authors
    users ||--o{ user_media : owns
    provider_id_map }o..o{ sg_plan_prices : "SG service ID mapping"
    provider_id_map }o..o{ wm_sub_prices : "WM source ID mapping"
    provider_id_map }o..o{ wm_rent_prices : "WM source ID mapping"
    provider_id_map }o..o{ wm_buy_prices : "WM source ID mapping"
    wm_title_id_map ||..o{ wm_title_fetches : "Watchmode title ID"
    wm_title_fetches ||..o{ wm_sub_prices : "title and region"
    wm_title_fetches ||..o{ wm_rent_prices : "title and region"
    wm_title_fetches ||..o{ wm_buy_prices : "title and region"
```

The solid relationships from `users` to `reviews` and `user_media` are enforced by SQL foreign keys with `ON DELETE CASCADE`. All dotted relationships are logical application joins, not foreign keys. No other foreign keys are declared in the supplied schema. Provider matching also depends on the mapping's source system and relationship type. Review and saved-media records use TMDB title IDs with a media type, not Watchmode IDs. The two staging tables are omitted from the diagram because they are import workspaces, not independent application entities.

### Inspect or export the schema

The schema file contains all 12 table definitions, including staging tables, defaults, unsigned types, indexes, and foreign keys. It preserves the existing character sets and collations but omits live table-level `AUTO_INCREMENT` counter values so a new database starts with fresh IDs. It contains no account records, cached offers, credentials, or other data.

For an existing installation, use `SHOW CREATE TABLE` to compare the deployed definitions with the committed schema. A schema-only export can also be made with `mysqldump --no-data` using the appropriate connection and TLS options. Do not commit production user data or database credentials. Treat changes to an existing installation as migrations, not fresh initialization.

## Database Maintenance

| Command | Purpose |
| --- | --- |
| `node scripts/importProviderMap.js` | Replace the provider mapping dataset after validating the CSV. |
| `node scripts/importWatchmodeTitleMap.js` | Refresh the Watchmode title ID mapping dataset. |
| `node scripts/importSubscriptionGaugePrices.js` | Refresh imported subscription plan prices. |
| `node scripts/cleanupWatchmodeCache.js` | Delete Watchmode price and fetch records beyond the 29-day retention period. |
| `node scripts/testTitlePrices.js 550 movie` | Manually exercise the pricing service for a movie. |
| `node scripts/testTitlePrices.js 1396 show` | Manually exercise the pricing service for a television show. |

The provider mapping importer performs transactional replacement. The Watchmode title and SubscriptionGauge importers populate staging tables before atomically swapping them into the live table names. Cache cleanup performs sequential deletions. Do not run overlapping instances of the same dataset importer against the same database.

Run cleanup regularly (for example, daily), and refresh the imported datasets as appropriate for their update frequency and API usage limits. No scheduling configuration is included in this archive; maintenance scripts are not automatically scheduled by `server.js`. Back up important database contents and verify the database target before maintenance.

The pricing diagnostic is not an isolated unit test. It uses the configured services and database and may trigger Watchmode requests or cache writes. See [scripts/README.md](scripts/README.md) for command details.

## Automated Testing and Code Quality

Install dependencies before running the automated tests:

```bash
npm ci
npm test
```

`npm test` executes `vitest run`. To run a particular test file or use watch mode:

```bash
npx vitest run tests/titlePrices.service.test.js
npx vitest
```

The backend contains 19 test files and two shared JavaScript helper modules. Tests cover the HTTP API, middleware, configuration, application startup, account transactions, avatar processing, review and media operations, and the TMDB and pricing services. Shared test infrastructure substitutes database and external API interactions where needed. Passing these tests does not independently establish that the deployed schema, real external APIs, or production networking work correctly.


See [tests/README.md](tests/README.md) and [tests/helpers/README.md](tests/helpers/README.md) for detailed coverage and fixture documentation.

## Deployment Considerations

For Azure App Service or another compatible Node.js hosting environment:

- Supply the required environment variables through the hosting configuration, using real HTTPS frontend and backend URLs in production. The example configuration notes that Azure App Service supplies `PORT`; do not override that platform-assigned value there.
- Use Node.js 24 or newer and install dependencies using the lockfile. Start the application with `npm start` or the equivalent hosting startup command.
- Set `NODE_ENV=production`. The Express application then trusts one reverse-proxy hop. Confirm this matches the actual hosting topology.
- Ensure the server can reach the MySQL database with TLS verification enabled and can make requests to TMDB and Watchmode.
- Configure CORS and cookies for the actual frontend/backend origins, including credentialed requests where required.
- Provision the database schema and datasets separately. Verify the health endpoint, a database-backed endpoint, and external API connectivity after deployment.
- Schedule maintenance separately and monitor failures, API quotas, and database usage.

The backend directory does not include deployment workflows or frontend configuration. The schema file supports fresh database initialization, but does not create cloud resources, configure networking, or migrate existing data. These instructions are not a complete cloud provisioning procedure.

## Maintenance Guidelines

Keep HTTP contracts synchronized with the frontend, place shared business logic in service modules, and use the centralized environment configuration rather than embedding credentials or deployment-specific values in source files. Update the relevant folder README and function-level documentation when responsibilities, endpoints, or data contracts change. Add regression tests for bug fixes and new behavior, especially around authentication, database transactions, external API validation, and pricing cache handling.

Do not expose private credentials, password hashes, or internal database errors in client-facing responses. Treat provider mappings, imported pricing data, and user data as distinct datasets with different maintenance requirements.
