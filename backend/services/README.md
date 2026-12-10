# Backend Services

The `backend/services/` directory contains reusable backend logic for account management, authentication sessions, profile image validation, external API communication, and streaming availability and pricing. These modules separate application logic from Express route handlers so that multiple routes and standalone scripts can reuse the same implementations.

Services are imported by other backend modules rather than executed directly. They generally return data or throw errors for the calling module to handle. The session service is an exception in that it directly sets an Express response cookie.

## Directory Contents

| File | Purpose |
| --- | --- |
| [`accountTransaction.js`](./accountTransaction.js) | Provides protected database transactions for account mutations and a shared account error class. |
| [`avatar.js`](./avatar.js) | Validates, re-encodes, and compresses JPEG profile images. |
| [`session.js`](./session.js) | Creates JWT authentication cookies and selects user fields permitted in API responses. |
| [`titlePrices.js`](./titlePrices.js) | Combines TMDB availability, SubscriptionGauge (SG) subscription plans, and Watchmode (WM) pricing using database-backed caching. |
| [`tmdbApi.js`](./tmdbApi.js) | Provides a centralized, authenticated, rate-limited interface to approved TMDB API endpoints. |
| [`tmdbProviders.js`](./tmdbProviders.js) | Retrieves and normalizes US streaming provider availability for a movie or television show. |
| [`watchmodeSourceNormalizer.js`](./watchmodeSourceNormalizer.js) | Validates and converts Watchmode source records into a consistent internal representation. |
| `README.md` | Documents the service interfaces, responsibilities, dependencies, and maintenance considerations. |

## Public Service Interfaces

These are JavaScript exports for use within the backend, not HTTP endpoints. See [`routes/README.md`](../routes/README.md) for the frontend-facing API.

| Export | Return value | Purpose |
| --- | --- | --- |
| `AccountError(status, message)` | Error instance (constructed with `new`) | Represents an account error with an associated HTTP status. |
| `withAccountTransaction(user, work)` | Promise of callback result | Runs account mutations within a protected database transaction. |
| `validateAvatar(dataUrl)` | `Promise<Buffer>` | Returns a validated and re-encoded JPEG. |
| `setSession(res, user)` | `void` | Sets a signed authentication cookie on an Express response. |
| `publicUser(user)` | Object | Returns the user's ID, username, and email. |
| `getTitlePrices(tmdbId, mediaType)` | `Promise<object>` | Resolves US availability and pricing for supported offer types. |
| `TmdbError(status, message, retryAfter)` | Error instance (constructed with `new`) | Represents a TMDB request error; retry delay is optional. |
| `tmdbRequest(path, params = {})` | Promise of parsed JSON | Sends a validated, authenticated GET request to TMDB. |
| `getTmdbProviderIds(tmdbId, mediaType)` | `Promise<object>` | Returns deduplicated US provider IDs and metadata. |
| `normalizeWatchmodeSource(source)` | Object | Returns a validated, normalized Watchmode source record. |

## Dependencies and Configuration

| Dependency | Used by | Purpose |
| --- | --- | --- |
| `../config/database.js` | Account transactions, title pricing | Shared MySQL connection pool. |
| `../config/env.js` | Sessions, TMDB API, title pricing | JWT signing secret and external API credentials. |
| `../config/cookies.js` | Sessions | Shared authentication cookie settings. |
| `jsonwebtoken` | Sessions | Signs JWT authentication tokens. |
| `sharp` | Avatar validation | Decodes and re-encodes JPEG images. |
| `@watchmode/api-client` | Title pricing | Retrieves title-specific Watchmode sources. |
| Node.js `fetch`, `AbortSignal`, `node:perf_hooks` | TMDB API | HTTP requests, timeouts, and monotonic request scheduling. |

Install the backend dependencies and configure the environment before running code that imports these services. Refer to [`config/README.md`](../config/README.md) for configuration requirements. External API credentials remain in backend configuration and should not be included in frontend requests or documentation examples.

## Account and Authentication Services

### `accountTransaction.js`

Centralizes transaction handling for operations that modify user-owned data.

**`AccountError(status, message)`** extends `Error` and exposes a `status` property that route handlers can use when constructing an HTTP response.

**`withAccountTransaction(user, work)`** accepts an authenticated user object containing `id` and `session_version` and an asynchronous callback. The callback receives the dedicated database connection and the current user record.

The function:

1. Acquires a database connection and begins a transaction.
2. Locks the corresponding `users` record using `SELECT ... FOR UPDATE`.
3. Verifies that the account still exists and its session version matches the authenticated request.
4. Executes `work(connection, current)` using the locked account record.
5. Commits the transaction and returns the callback's result.
6. Rolls back on failure, rethrows the original error, and releases the connection in `finally`.

A missing account or invalidated session produces `AccountError(401, "Invalid or expired session")`. Database and callback failures are propagated to the caller. Rollback failures are suppressed so they do not replace the original error.

Example (within an authenticated route handler):

```js
import {withAccountTransaction} from "../services/accountTransaction.js";

const result = await withAccountTransaction(req.user, async (connection, current) => {
    await connection.execute(
        "UPDATE users SET bio = ? WHERE id = ?",
        [validatedBio, current.id]
    );
    return {bio: validatedBio};
});
```

The example assumes `req.user` has been populated by authentication middleware and `validatedBio` has already been validated. Use the supplied connection for all operations that must belong to the transaction. Queries executed through the general pool are not automatically part of it. Serialization applies to operations that acquire the same user-row lock; this function does not independently authorize arbitrary callback operations or replace request authentication.

### `avatar.js`

**`validateAvatar(dataUrl)`** accepts a Base64-encoded JPEG data URL and returns a binary `Buffer` suitable for database storage. It does not write the image to the database itself.

| Constraint | Implementation |
| --- | --- |
| Input format | `data:image/jpeg;base64,...` with canonical Base64 encoding. |
| Maximum input and output size | 60 KiB (61,440 bytes). |
| Maximum dimensions | 256 × 256 pixels. |
| Maximum decoded pixel count | 65,536 pixels. |
| Image type | Actual decoded JPEG, not just a declared MIME type. |
| JPEG quality attempts | 85, 70, 55, then 40. |

The service checks the encoded length before decoding, checks the decoded size and encoding, verifies image metadata through `sharp`, rejects decoding warnings, corrects orientation, and re-encodes without preserving embedded metadata. It returns the first output that satisfies the size limit.

Invalid input, unsupported image dimensions, decoding failures, or an image that cannot be compressed to the required size result in an `AccountError` with status `400`. The service rejects oversized dimensions rather than resizing images to fit.

### `session.js`

Provides two shared authentication utilities:

**`setSession(res, user)`** signs a JWT using `config.jwtSecret` and the HS256 algorithm. The payload contains `id` and `sv` (the numeric account session version). Both the JWT and cookie have a one-hour lifetime: 3,600 seconds for the token and 3,600,000 milliseconds for the cookie. The cookie is named `token` and uses the settings returned by `authCookieOptions()`.

The session version supports invalidation of previously issued tokens when the account version changes. Creating a token is not the same as validating an incoming request; verification is handled by the authentication middleware.

**`publicUser(user)`** constructs an object containing only:

```js
{
    id: user.id,
    username: user.username,
    email: user.email
}
```

Use this helper when returning the authenticated user's account information instead of serializing a complete database row. Password hashes, session versions, and other fields are excluded. The helper includes the email address and is not a general-purpose public profile formatter for unrelated users.

## External API and Provider Services

### `tmdbApi.js`

Provides the shared TMDB HTTP client. All requests through this service target `https://api.themoviedb.org/3/` using the backend's TMDB read access token as a Bearer credential. The client sends GET requests, rejects redirects, and returns the parsed upstream JSON without transforming its structure.

```js
import {tmdbRequest} from "../services/tmdbApi.js";

const movies = await tmdbRequest("movie/popular", {
    language: "en-US",
    page: 1
});

const details = await tmdbRequest("movie/550", {
    append_to_response: "credits,watch/providers"
});
```

#### Supported endpoints

Paths are relative to the TMDB API base URL, without a leading slash. In the table, `{id}` denotes a positive integer consisting of one to ten digits without leading zeros. Parenthesized alternatives represent separate supported paths, not literal URL characters.

| Endpoint family | Supported paths |
| --- | --- |
| Movie lists | `movie/(top_rated, now_playing, popular, upcoming)` |
| TV lists | `tv/(top_rated, popular, airing_today, on_the_air)` |
| Trending | `trending/(all, movie, tv, person)/(day, week)` |
| Search | `search/(movie, tv, multi, person, keyword, company)` |
| Discovery | `discover/movie`, `discover/tv` |
| Title details | `movie/{id}`, `tv/{id}` |
| Title availability | `(movie, tv)/{id}/watch/providers` |
| Title resources | `(movie, tv)/{id}/(credits, external_ids, images, videos, recommendations, similar, reviews)` |
| Movie-specific resource | `movie/{id}/release_dates` |
| TV-specific resources | `tv/{id}/(content_ratings, aggregate_credits)` |
| Genre lists | `genre/(movie, tv)/list` |
| Provider reference data | `watch/providers/(movie, tv, regions)` |
| Certification lists | `certification/(movie, tv)/list` |
| Configuration | `configuration`, `configuration/(countries, jobs, languages, primary_translations, timezones)` |

Title detail requests may append `credits`, `videos`, `images`, `recommendations`, `similar`, `reviews`, `external_ids`, `watch/providers`, and `keywords`. Movie details additionally support `release_dates`; TV details support `content_ratings` and `aggregate_credits`. Appended resources are not necessarily permitted as standalone endpoints (for example, `keywords` is permitted as an appended resource but not as a standalone title resource).

The `rules` array in the source defines the exact endpoint-specific query parameter allowlists. Discovery supports filters including genre, rating, runtime, provider, original language, keyword, and country, with additional movie- or TV-specific filters. Consult the rule for the relevant endpoint before adding new parameters.

#### Request validation

- Only approved relative endpoint paths are accepted. Absolute URLs, traversal sequences, and embedded query strings are rejected.
- Parameters may be supplied as an object or `URLSearchParams`. Unsupported names and duplicate entries are rejected, even when the value is empty.
- Allowed empty strings, `null`, and `undefined` values are omitted. Other values must be strings, booleans, or finite numbers, with a maximum string length of 500 characters.
- Page values must be integers from 1 through 500. Search requests require a nonblank `query`.
- Every comma-separated `append_to_response` resource must appear in the endpoint's allowlist.

#### Request scheduling

| Setting | Value |
| --- | --- |
| Target maximum request start rate | 40 requests/second |
| Minimum interval between starts | 25 ms |
| Maximum pending requests | 200 |
| Maximum in-flight requests | 32 |
| Individual request timeout | 15 seconds after leaving the queue |

All callers in the same Node.js process share a FIFO request queue. The scheduler uses `performance.now()` to space requests and maintain concurrency limits. Requests that arrive when the pending queue is full are rejected. These limits are process-local, not a distributed rate limiter across multiple server instances. Queue wait time is separate from the individual request timeout.

When TMDB returns HTTP `429`, the service pauses new request starts using the upstream `Retry-After` value (integer seconds or HTTP date), with a minimum/fallback of one second. The failed request is not automatically retried; already-running requests are not canceled by the cooldown.

#### Error handling

`TmdbError` exposes `name`, `message`, `status`, and an optional `retryAfter` value in seconds.

| Status | Meaning |
| --- | --- |
| `400` | Invalid endpoint or parameters, or upstream bad request. |
| `404` | Upstream resource not found. |
| `422` | Upstream request rejected. |
| `429` | TMDB rate limit reached; retry delay provided. |
| `502` | Other unsuccessful upstream responses, network failures, or JSON parsing failures. |
| `503` | Local pending queue full; retry delay of one second provided. |
| `504` | Request aborted or timed out. |

Upstream authentication errors are not represented as application-user authentication failures. The service translates them into upstream service errors instead.

### `tmdbProviders.js`

**`getTmdbProviderIds(tmdbId, mediaType)`** retrieves title-specific US watch provider information through `tmdbRequest()`. It validates that the title ID converts to a positive safe integer and accepts `movie` or `show` as the media type, translating `show` to TMDB's `tv` path.

The service calls `movie/{id}/watch/providers` or `tv/{id}/watch/providers` and reads `results.US`. If no US data is present, the provider collections are empty.

| Return field | Description |
| --- | --- |
| `tmdbId` | Validated numeric title ID. |
| `mediaType` | `movie` or `show`. |
| `providersByType` | Deduplicated numeric provider ID arrays under `flatrate`, `rent`, `buy`, `free`, and `ads`. |
| `allProviderIds` | Deduplicated numeric IDs across all five categories. |
| `tmdbLink` | US availability link, or `null`. |
| `providerDetailsById` | Provider name and logo path indexed by numeric provider ID. |

Invalid provider IDs in the upstream result are skipped. For providers appearing in multiple categories, the first non-null name and logo path are retained. TMDB errors propagate from the shared client. This service does not retrieve prices or access the database.

**Media type convention:** Both `getTmdbProviderIds()` and `getTitlePrices()` use `show`, not `tv`, for television. Callers using the application's `tv` convention must translate it at the service boundary.

### `watchmodeSourceNormalizer.js`

**`normalizeWatchmodeSource(source)`** validates one Watchmode source returned by `title.getSources()` and converts it to an internal object. It performs no network or database operations.

The source must be an object with a positive safe-integer `source_id` after conversion, an offer type in `sub`, `rent`, `buy`, `free`, `tve`, or `ads`, and a two-letter region code after normalization. Unsupported required fields cause an error.

| Normalized field | Description |
| --- | --- |
| `wmSourceId` | Numeric Watchmode provider/source ID. |
| `sourceName` | Provider name, defaulting to `Unknown`; limited to 200 characters. |
| `type`, `region` | Lowercase offer type and uppercase region code. |
| `format` | Offer format, limited to 100 characters, or `null`. |
| `price` | Two-decimal string for a recognized numeric price, or `null`. |
| `rawPrice` | Original price representation, limited to 100 characters, or `null`. |
| `currency` | `USD` for recognized prices; otherwise `null`. |
| `webUrl` | Original URL if it starts with HTTP or HTTPS; otherwise `null`. |
| `seasons`, `episodes` | Nonnegative safe-integer counts (including zero), or `null`. |
| `rawSource` | JSON serialization of the entire original source record. |

Finite numeric prices and simple numeric or dollar-prefixed strings are recognized. Recognized prices outside 0–99,999,999.99 are rejected. Missing or unrecognized price representations remain unknown, rather than being converted to zero. The USD assignment is an application assumption for the US pricing workflow, not currency conversion or verification. Season and episode counts do not establish the unit to which a TV price applies.

The normalizer accepts other two-letter region codes, but the title pricing service filters normalized records to `US`. Only subscription, rental, and purchase offers are stored in the dedicated pricing tables. The season and episode counts are not separately inserted into those tables by the current pricing service; the original record remains available in `raw_source`.

## Title Pricing Service

### `titlePrices.js`

**`getTitlePrices(tmdbId, mediaType)`** retrieves US streaming availability and pricing for a positive TMDB title ID and media type `movie` or `show`. This is the main coordination service for pricing and combines external provider information with previously imported database datasets and cached Watchmode results.

#### Pricing source precedence

| Source | Responsibility |
| --- | --- |
| TMDB | Determines which providers and offer types are available for the title. |
| SubscriptionGauge (SG) | Supplies subscription plan prices, billing intervals, and verification information from imported database records. |
| Watchmode (WM) | Supplies rental and purchase offers, plus subscription offers when applicable known SG pricing is unavailable. |

TMDB categories `flatrate`, `rent`, and `buy` become internal types `sub`, `rent`, and `buy`. Although the provider helper also returns `free` and `ads`, the pricing service does not include those categories in its pricing result. A provider available only in those categories is omitted.

#### Data flow

1. Validate the title ID and media type, then obtain US provider availability through `getTmdbProviderIds()` and `tmdbRequest()`.
2. Group supported offer categories by TMDB provider ID. Return an empty provider list immediately when there are no supported providers.
3. Read the provider ID mappings and associated SG subscription plans from the database.
4. Resolve the TMDB title ID and media type to a Watchmode title ID and load its fetch metadata when a mapping exists. Multiple title mappings cause an error rather than selecting an arbitrary record.
5. Determine whether rental, purchase, or fallback subscription prices require Watchmode data. Only offer types with a WM provider mapping can trigger a refresh.
6. Refresh Watchmode data if needed, a title mapping exists, and the last successful snapshot is not fresh, subject to concurrency and retry controls.
7. Load usable cached offers and match them to TMDB providers by exact external provider IDs, not by provider names.
8. Return provider pricing options, unresolved offer types, cache diagnostics, and warnings.

The service reads imported SG prices rather than contacting SubscriptionGauge during a title lookup. Provider logos are obtained from the original TMDB availability response; the service constructs `w92` image URLs without requesting additional TMDB metadata.

#### Database tables

| Table | Purpose | Service access |
| --- | --- | --- |
| `provider_id_map` | Links TMDB provider IDs to SG service IDs and WM source IDs. | Read |
| `sg_plan_prices` | Imported subscription plans, prices, billing intervals, and verification metadata. | Read |
| `wm_title_id_map` | Maps TMDB title IDs and media types to Watchmode title IDs. | Read |
| `wm_title_fetches` | Records attempts, successful fetch times, status, counts, and errors by title and region. | Read/write |
| `wm_sub_prices` | Cached Watchmode subscription offers. | Read/replace |
| `wm_rent_prices` | Cached Watchmode rental offers. | Read/replace |
| `wm_buy_prices` | Cached Watchmode purchase offers. | Read/replace |

These tables must already exist. The service does not initialize the database schema. See [`scripts/README.md`](../scripts/README.md) for dataset imports and cache maintenance, and [`data/README.md`](../data/README.md) for provider mapping information.

#### Watchmode caching and refresh behavior

| Condition | Behavior |
| --- | --- |
| Successful snapshot at most 7 days old | Fresh; no refresh needed. |
| Snapshot older than 7 days but at most 29 days old | Stale but usable; attempt refresh if required, retaining the old snapshot as fallback. |
| Snapshot older than 29 days, or no successful snapshot | Offers cannot be used. |
| Failed attempt less than 30 minutes ago | Skip another refresh until the retry cooldown expires. |
| Another worker holds the title/region lock | Skip the concurrent refresh without waiting. |
| No Watchmode title mapping | Skip the external request. |
| No offer types need Watchmode | No refresh is attempted. |

Cache age is measured from `last_success_at`, not `last_attempt_at`. A failed request therefore cannot extend the usable lifetime of old pricing data. Refreshes are demand-driven, not scheduled by the service.

A dedicated MySQL connection obtains a named lock (`wm-price:US:{watchmodeId}`) using `GET_LOCK` with a zero-second timeout. The service rechecks freshness and the retry cooldown after acquiring the lock. Watchmode requests use a 15-second client timeout and request the US region.

After a successful API response, every source is normalized before filtering to the US. The service deletes the previous title/region offers, inserts the new supported offers, and updates successful-fetch metadata in one transaction. An empty successful result is also cached to avoid repeatedly requesting a title with no offers. A failed replacement rolls back the transaction; the refresh failure handler attempts to record the failure without overwriting the last successful timestamp. The named lock is released on a best-effort basis and the connection is returned to the pool in `finally`.

#### Subscription and offer applicability

SG plan options are deduplicated by external service and plan ID. The provider mapping's relationship type determines the applicability label:

| Relationship type | `priceApplicability` |
| --- | --- |
| `channel_route` | `standalone_price_not_verified_for_channel` |
| `bundle_component` | `bundle_option` |
| All other relationships | `service_plan` |

A known SG price takes precedence over Watchmode subscription pricing unless it has the standalone-channel warning label. The current precedence check does not separately require a particular `verificationStatus` or mapping confidence. Unknown SG plans and standalone-channel options can still appear in the returned options alongside WM fallback offers.

Watchmode offers are deduplicated by source ID, format, price, and URL within an offer type. Numeric prices are returned as numbers; missing prices remain `null`, with `priceStatus: "unknown"`. WM subscription billing intervals are unknown (`null`), and movie prices use `priceScope: "movie"` for rental/purchase. TV rental/purchase offers use `unspecified_tv_unit` rather than claiming the price covers an entire season or series. WM subscription offers use `unspecified`.

#### Return structure

| Field | Description |
| --- | --- |
| `tmdbId`, `mediaType`, `region` | Requested title identifier, media category, and `US`. |
| `providers` | Provider results containing `tmdbProviderId`, `providerName`, `logoPath`, `logoUrl`, `options`, and `unresolved`. |
| `watchmode` | Watchmode title ID, API-call flag, cache status, and (on the normal lookup path) refresh status and last successful fetch time. |
| `warnings` | Messages describing failed refreshes, active cooldowns, concurrent refreshes, or missing title mappings when relevant. |

SG options include plan and service information, price, currency, billing interval, monthly equivalent, verification status, price-check date, source/service URLs, and relationship/applicability metadata. WM options include source information, price, currency, format, scope, web URL, and fetch timestamp. Both contain `type`, `priceSource`, `priceStatus`, and `planName` (null for WM).

Unresolved offer records contain the internal `type` and one of these `reason` values:

| Reason | Meaning |
| --- | --- |
| `no_wm_provider_mapping` | No matching Watchmode provider mapping. |
| `no_wm_title_mapping` | No corresponding Watchmode title ID. |
| `no_matching_wm_offer` | A fresh snapshot has no matching offer for this type. |
| `watchmode_data_missing_or_stale` | No matching offer and the snapshot is not fresh. |

An unresolved record is not equivalent to an unknown price: a matching WM offer with a null price can still be returned as an option and will not generate an unresolved record merely because its price is unknown.

Cache status values are `fresh`, `stale_but_usable`, `missing_or_expired`, `missing_title_id`, and `not_needed` (the empty-provider early return). Refresh status values on the normal lookup path are `not_needed`, `already_fresh`, `refreshed`, `failed`, `refresh_in_progress`, and `retry_cooldown`.

Example:

```js
import {getTitlePrices} from "../services/titlePrices.js";

const pricing = await getTitlePrices(550, "movie");
console.log(pricing.providers, pricing.watchmode, pricing.warnings);
```

This is a live service call: it can contact TMDB and Watchmode and may update the database cache. Invalid arguments, TMDB failures, and required database lookup errors can propagate to callers. Watchmode refresh failures are generally represented through refresh status and warnings, with usable cached data retained where possible.

## Maintenance Guidelines

- Keep account mutations that require serialization inside `withAccountTransaction()` and use the provided connection throughout the transaction.
- Keep JWT signing, cookie settings, authentication middleware, and session-version invalidation consistent when modifying authentication behavior.
- Add new TMDB endpoints or query parameters to the explicit allowlists rather than bypassing the shared client. Account for process-local scheduling if the backend is deployed across multiple workers.
- Keep provider mappings and imported pricing datasets current. TMDB availability and external pricing are independent data sources and may not always agree.
- Preserve unknown prices, unknown billing intervals, and uncertain price scopes. Do not interpret missing data as a free offer or assume that an individual TV offer covers an entire series.
- Coordinate the Watchmode retention period with `scripts/cleanupWatchmodeCache.js`. Do not mark failed refreshes as successful or remove usable fallback offers before a replacement snapshot commits.
- Test validation, error propagation, transaction rollback, provider mapping edge cases, and cache freshness boundaries when modifying these services. Use mocked external responses and isolated database fixtures for automated tests instead of production credentials or live account data.

## Related Directories

| Directory | Relationship to services |
| --- | --- |
| [`config/`](../config/README.md) | Supplies shared environment, database, and cookie configuration. |
| [`data/`](../data/README.md) | Maintains the provider identifier mapping used by pricing. |
| [`middleware/`](../middleware/README.md) | Authenticates requests and supplies user information for protected operations. |
| [`routes/`](../routes/README.md) | Exposes service functionality through the backend HTTP API. |
| [`scripts/`](../scripts/README.md) | Imports pricing datasets, cleans expired cache records, and provides a manual pricing diagnostic. |

This document describes the current service implementations. External API behavior, database schema definitions, deployment settings, and route-level permissions are maintained separately.
