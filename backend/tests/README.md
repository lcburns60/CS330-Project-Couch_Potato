# Backend Tests

## Overview

This directory contains the automated tests for the backend Express application. The tests use Vitest for assertions, parameterized cases, mocks, and lifecycle hooks, and Supertest for HTTP requests against the Express application.

The suite covers application startup and configuration, HTTP routes and middleware, authentication and account management, user media and reviews, and the services responsible for provider availability and pricing. Tests replace database and external API boundaries where appropriate so that they can exercise backend behavior without relying on production data or live API credentials.

The `helpers/` subdirectory contains reusable fixtures and mock infrastructure. See [helpers/README.md](helpers/README.md) for its interfaces and usage.

## Directory Contents

| File | Purpose |
| --- | --- |
| `account.routes.test.js` | Tests account endpoints, mutation Origin checks, profile fields, bio and username validation, avatar updates, password changes, and transactional account/data deletion. |
| `account.test.js` | Tests account and session regression scenarios, including password hashing, stale sessions, duplicate usernames, data deletion, rollback, and actual JPEG validation. |
| `accountTransaction.test.js` | Tests the shared account transaction service, user row locking, session revalidation, callback execution, commit/rollback behavior, and connection cleanup. |
| `api.routes.test.js` | Tests the TMDB and title-pricing HTTP interfaces, query forwarding, service argument order, status translation, retry headers, and suppression of internal error details. |
| `app.boundaries.test.js` | Tests CORS response headers, browser preflight requests, and the 100 KiB JSON request-body boundary. |
| `app.environment.test.js` | Tests environment-dependent proxy trust, request logging, and health responses while substituting no-op routers. |
| `app.test.js` | Smoke tests for the health endpoint, unknown routes, and malformed JSON. |
| `auth.routes.test.js` | Tests registration, login, logout, JWT cookies, input validation, password boundaries, authentication middleware, and session version checks. |
| `avatar.loop.test.js` | Tests avatar input and metadata validation, compression retries, byte limits, and image-processing errors with a mocked Sharp implementation. |
| `config.test.js` | Tests environment loading, required variables, numeric port validation, immutable configuration, and same-site/cross-site cookie options. |
| `database.config.test.js` | Tests encrypted MySQL pool configuration, test-mode startup behavior, connection checks, and startup error handling using a mocked MySQL driver. |
| `providers.test.js` | Tests TMDB provider retrieval, media-type translation, US availability categories, provider deduplication, invalid IDs, and upstream error propagation. |
| `rate-limit.test.js` | Exercises the real shared authentication and password-verification rate limiters at their 20-attempt boundaries. |
| `reviews.routes.test.js` | Tests public review retrieval, authenticated review creation/listing/deletion, validation, ownership constraints, database errors, and rollback. |
| `server.startup.test.js` | Tests whether the server calls `listen` with the configured port and logs successful startup, without opening a real server listener. |
| `titlePrices.service.test.js` | Tests pricing resolution, provider mapping, SubscriptionGauge/Watchmode precedence, cache freshness, retry cooldown, refresh locks, transactions, and failure recovery. |
| `tmdbApi.service.test.js` | Tests the TMDB endpoint allowlist, query validation, request construction, upstream error handling, and shared request scheduler. |
| `userMedia.routes.test.js` | Tests recently viewed history, favorites, watchlists, membership checks, ID validation, user scoping, history trimming, idempotent deletion, and transaction failures. |
| `watchmodeNormalizer.test.js` | Tests Watchmode source normalization, offer types, region and price validation, optional counts, URL schemes, truncation, and preservation of raw records. |
| `helpers/` | Shared backend test setup, authentication fixtures, pricing fixtures, and database query doubles. |

There are 19 test files and two shared JavaScript helper modules. Parameterized tests (`test.each`) exercise multiple cases within a single test definition.

## Running the Tests

From the `backend/` directory, install the dependencies and run Vitest:

```bash
npm ci
npx vitest run
```

Run an individual file or filter the test names:

```bash
npx vitest run tests/titlePrices.service.test.js
npx vitest run tests/auth.routes.test.js
npx vitest run tests/rate-limit.test.js
npx vitest run -t "cache"
```

For interactive development, use `npx vitest` to run in watch mode. Keep test-file isolation enabled, particularly for the rate limiter and modules that retain state between requests.

If the backend defines an npm test script, `npm test` may also be used according to that script's configuration. The backend `package.json`, Vitest configuration, and CI workflows are outside this directory; consult those files for the project's exact commands, coverage configuration, and CI requirements.

## Test Organization and Isolation

### HTTP route and application tests

Supertest sends requests to the real Express app, exercising middleware, route dispatch, response serialization, cookies, and status codes. Most route suites use [helpers/backend.js](helpers/backend.js), which replaces the database module before importing the app and supplies synthetic environment values and a signed test session.

The API route tests additionally mock the TMDB and pricing services so router behavior is tested independently of external API clients. The account and authentication route suites mock `express-rate-limit` to avoid unrelated throttling during validation tests. `rate-limit.test.js` instead uses the real limiters to verify that the first 20 invalid attempts reach the handler and attempt 21 returns HTTP 429.

Application boundary tests distinguish CORS headers from authorization: an unapproved Origin does not automatically produce a 403 response. Account mutation tests separately exercise the account-specific Origin guard.

### Service and configuration tests

Service tests call production functions directly while replacing selected dependencies. Examples include:

- `accountTransaction.test.js`: simulated pool and transaction connection, with failures injected at acquisition, transaction, query, commit, or callback stages.
- `avatar.loop.test.js`: mocked Sharp metadata and compression results; actual JPEG decoding is exercised separately in account tests.
- `config.test.js`: stubs environment variables and `process.loadEnvFile`, resets the module cache before each test, and restores the environment afterward.
- `database.config.test.js`: mocks MySQL pool creation and connection behavior rather than opening a database connection.
- `tmdbApi.service.test.js`: mocks `fetch`, configuration, and time; resets the module and scheduler between cases.
- `titlePrices.service.test.js`: keeps production pricing orchestration and source normalization real while mocking TMDB provider retrieval, the Watchmode client, configuration, and database queries.

### Boundary and failure-path coverage

The tests include invalid inputs, empty collections, repeated entries, exact limits, and values immediately above or below limits. Examples verified by the supplied cases include:

| Area | Tested behavior |
| --- | --- |
| JSON body size | 102,399, 102,400, and 102,401 bytes. |
| Registration/password changes | Password byte-length boundaries, including 8 and 72 bytes and multibyte rejection cases. |
| Profile bio | Empty bio and lengths up to 500 characters; 501 rejected. |
| Reviews | Rating endpoints of 1 and 5, title lengths up to 150, and invalid values. |
| Recently viewed history | Retrieval of up to 50 items and trimming only entries exceeding 50. |
| Authentication and password verification rate limits | Attempts 20 and 21, including `Retry-After` on the blocked authentication request. |
| Avatar compression | Success on attempts 1–4; failure when all four attempts exceed the cap. |
| TMDB scheduler | 40 request starts per second, 32 simultaneous in-flight requests, 200 pending requests, FIFO dispatch, and 429 cooldown behavior. |
| Pricing cache | Fresh, stale, and expired cache states, retry cooldown at 30 minutes, concurrent refresh rechecks, and failed database/API operations. |

## Dependencies and Test Data

| Dependency | Use in the tests |
| --- | --- |
| `vitest` | Test runner, assertions, mocks, fake timers, module resets, and lifecycle hooks. |
| `supertest` | HTTP requests against an Express application without starting the normal production server. |
| `jsonwebtoken` | Creation and verification of signed test-session cookies. |
| `bcryptjs` | Synthetic password hashes and verification of password changes. |
| `sharp` | Real JPEG generation and validation in account tests; mocked image processing in avatar-loop tests. |
| `mysql2/promise` | Database driver boundary mocked in database configuration tests. |
| `@watchmode/api-client` | Mocked Watchmode client in pricing service tests. |
| `express-rate-limit` | Real limiter behavior in rate-limit tests; mocked in selected route suites. |

The tests use dummy secrets, credentials, provider IDs, URLs, and user information. Do not replace these with production credentials or customer data. Several suites set environment variables before importing production modules because configuration is loaded during module evaluation.

## Maintenance Guidelines

- Add regression tests when fixing defects or changing backend behavior. Test observable responses and relevant side effects rather than unrelated implementation details.
- Use parameterized cases for input limits and variations, including empty, typical, and boundary cases.
- Mock external I/O at the appropriate boundary; keep the production function or router being tested real.
- Reuse the shared fixtures when suitable. Reset mocks, timers, and mutable state between cases.
- When testing database changes, verify parameter binding, ownership restrictions, transaction behavior, and cleanup as applicable.
- Update pricing query fixtures when database table or column names change. Unexpected SQL in the pricing double is intentionally rejected.
- Do not interpret passing mocked tests as proof that deployed infrastructure, real MySQL constraints, or live third-party APIs are functioning. Those require separate integration or deployment verification.

## Related Directories

- [config/](../config/README.md) — Environment, database, and cookie configuration.
- [middleware/](../middleware/README.md) — Authentication middleware.
- [routes/](../routes/README.md) — Backend HTTP interfaces.
- [services/](../services/README.md) — Backend service functions and external API integration.
- [scripts/](../scripts/README.md) — Operational scripts, including a manual pricing diagnostic distinct from this automated suite.
