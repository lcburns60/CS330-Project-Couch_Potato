# Backend Test Helpers

## Overview

This directory contains shared test infrastructure for the backend Vitest suites. It provides synthetic users and authentication cookies, simulated database connections, pricing records, and reusable utilities for inspecting database calls.

These modules are imported by test files rather than executed as standalone tests. They are not production application code and must not be used as substitutes for a real database or API client outside the test environment.

## Directory Contents

| File | Purpose |
| --- | --- |
| `backend.js` | Sets up the Express application with a mocked database, synthetic environment configuration, signed JWT cookies, and reusable HTTP and transaction fixtures. |
| `titlePrices.js` | Provides deterministic pricing fixtures and a SQL-dispatching database double for the pricing service tests. |

## `backend.js`

### Setup and Lifecycle

The helper mocks `../../config/database.js` before importing the database and Express application. It assigns test-only environment variables, including frontend/backend URLs, dummy database credentials, a signing secret, and dummy TMDB and Watchmode keys.

The default synthetic user has ID `7`, username `tester`, email `test@example.com`, session version `0`, and a bcrypt hash of the test password `old-password`. The cookie is signed using the test secret, so the real authentication middleware can verify it.

Before each test, the helper resets mocks, configures the default database results, resolves transaction operations, and suppresses expected `console.error` output. After each test, it restores spies and mocks using `vi.restoreAllMocks()`.

### Exported Interface

| Export | Purpose |
| --- | --- |
| `pool` | Mocked database module with `execute` and `getConnection` spies. |
| `app` | Express application imported after the database mock and environment setup. |
| `user` | Default synthetic account record, including password hash and session version. |
| `token(payload, options)` | Signs a JWT. By default, the payload is `{ id: 7, sv: 0 }` and the token expires in 3,600 seconds. |
| `cookie` | Default `token` cookie string containing a signed test JWT. |
| `http()` | Returns a Supertest request interface for `app`. |
| `authenticated(method, path)` | Constructs a Supertest request with the default authentication cookie attached. |
| `dbError(code)` | Creates a simulated database error with the supplied error code. |
| `connection` | Shared transaction double with `beginTransaction`, `execute`, `commit`, `rollback`, and `release` spies. |
| `locked()` | Returns `[[user]]`, simulating the rows from a successful account lookup or lock. |
| `written()` | Returns `[{ affectedRows: 1, insertId: 42 }]`, simulating a successful database write. |

The default `pool.execute` resolves to `locked()`. The transaction connection resolves queries containing `FOR UPDATE` to `locked()` and other queries to `written()`. Tests can override these behaviors to simulate missing users, stale session versions, duplicate entries, or database failures.

### Example Usage

```javascript
import { test, expect } from 'vitest';
import { http, authenticated, pool } from './helpers/backend.js';

test('profile requires authentication', async () => {
    const response = await http().get('/account/profile');
    expect(response.status).toBe(401);
});

test('missing account invalidates the session', async () => {
    pool.execute.mockResolvedValueOnce([[]]);

    const response = await authenticated('get', '/auth/test');
    expect(response.status).toBe(401);
});
```

Examples assume the importing test is located directly in `backend/tests/`.

### Limitations

This helper returns predefined results rather than maintaining relational database state. A successful simulated write does not actually insert, update, or delete a record. Tests must explicitly assert the expected SQL, parameters, and transaction calls when those behaviors matter. Its mock does not independently validate arbitrary SQL.

The helper does not globally mock every external API client. A test exercising a route that calls an external service must mock the relevant service or transport separately, as `api.routes.test.js` does.

## `titlePrices.js`

### Purpose

This helper supports `titlePrices.service.test.js` by supplying consistent provider mappings, subscription plans, Watchmode offers, and cache metadata. It keeps SQL-dependent fixture logic in one place and provides independent state and spies for each call to `makeDatabase()`.

### Constants and Fixture Factories

| Export | Purpose |
| --- | --- |
| `NOW` | Fixed reference timestamp: December 8, 2026, at 12:00 UTC, expressed in milliseconds. |
| `DAY` | Milliseconds per day (`86400000`). |
| `MINUTE` | Milliseconds per minute (`60000`). |
| `TITLE` | Default TMDB title ID (`123`). |
| `WM_TITLE` | Default Watchmode title ID (`987`). |
| `snapshot(age = DAY, overrides = {})` | Creates a successful cache snapshot with success and attempt timestamps relative to `NOW`. |
| `mapping(system = 'WM', id = 1, external = 11, overrides = {})` | Creates a provider mapping with a direct relationship by default. |
| `plan(id = 1, service = 21, overrides = {})` | Creates a SubscriptionGauge plan row with verified monthly USD pricing of `9.99`. |
| `offer(id = 11, overrides = {})` | Creates a cached Watchmode offer row with HD format and USD pricing of `3.99`. |
| `source(type = 'rent', id = 11, overrides = {})` | Creates a raw Watchmode API source with US availability and numeric pricing of `3.99`. |

Each factory applies `overrides` last, allowing tests to model invalid, missing, stale, or alternative records without duplicating the default fixture.

### Database Double

`makeDatabase()` returns an object containing:

| Property | Purpose |
| --- | --- |
| `state` | Mutable fixture data and switches controlling query responses and failure scenarios. |
| `connection` | Mocked dedicated connection with SQL execution and transaction lifecycle spies. |
| `poolExecute` | Mocked pool-level query dispatcher. |
| `getConnection` | Spy resolving to the mocked dedicated connection. |

The pool-level dispatcher recognizes reads from `provider_id_map`, `sg_plan_prices`, `wm_title_id_map`, `wm_title_fetches`, and the three Watchmode price tables (`wm_sub_prices`, `wm_rent_prices`, and `wm_buy_prices`). The connection-level dispatcher recognizes lock acquisition/release, cache metadata reads, price-table deletions and insertions, and cache metadata insertions.

Reads return fixture rows and empty field metadata in the MySQL2 `[rows, fields]` format. Recognized writes return an affected-row result and are recorded by spies; they do not automatically mutate fixtures. Unrecognized SQL throws an error.

### Mutable State

| Field | Purpose |
| --- | --- |
| `mappings` | Provider mapping rows. Defaults to one Watchmode mapping. |
| `plans` | SubscriptionGauge plan rows. Defaults to an empty array. |
| `titleRows` | Watchmode title ID mapping rows. |
| `poolSnapshot` | Cache metadata returned by the initial pool read. Defaults to a successful one-day-old snapshot. |
| `lockSnapshot` | Optional cache metadata returned after acquiring a lock; can simulate another worker refreshing the cache first. When undefined, the pool snapshot is used. |
| `offers` | Cached price rows grouped by `sub`, `rent`, and `buy`. Defaults to one rental offer and empty subscription/purchase arrays. |
| `lockRows` | Simulated lock acquisition result. Defaults to `[{ acquired: 1 }]`. |
| `afterRefresh` | Optional snapshot used for subsequent pool cache reads. Explicit `null` can represent an absent snapshot. |
| `fail` | Optional `(sql, params) => boolean` predicate that causes a matching dedicated-connection query to throw. |
| `readCount` | Counts pool reads of cache metadata, allowing the helper to distinguish initial and subsequent reads. |

### SQL Inspection Utilities

| Export | Purpose |
| --- | --- |
| `compactSql(sql)` | Collapses whitespace and trims SQL to make matching independent of indentation and line breaks. |
| `callsMatching(mock, pattern)` | Returns recorded mock calls whose normalized SQL matches a regular expression, preserving the original arguments for further assertions. |

### Example Usage

```javascript
import { makeDatabase, snapshot, DAY, callsMatching } from './helpers/titlePrices.js';

const db = makeDatabase();

// Simulate a stale cache and a refresh failure during a price-table write.
db.state.poolSnapshot = snapshot(8 * DAY);
db.state.fail = sql => /^INSERT INTO wm_rent_prices/.test(sql);

// After the service has been invoked using this database double:
const rentWrites = callsMatching(db.connection.execute, /^INSERT INTO wm_rent_prices/);
```

The calling test must wire the service's mocked database module to `db.poolExecute` and `db.getConnection`, and mock its external API dependencies, before invoking the production service. See [titlePrices.service.test.js](../titlePrices.service.test.js) for the complete setup.

The fixed timestamp is a fixture reference, not a global clock override; the pricing suite separately mocks `Date.now()` to return `NOW`.

## Maintenance Guidelines

- Keep synthetic credentials and user records separate from real account data.
- Use fresh pricing database doubles for each test and restore mocks after each case.
- Extend fixture factories with explicit overrides rather than sharing mutable state across tests.
- Update SQL dispatch rules and fixtures alongside pricing schema changes. Do not silently accept unknown SQL.
- Keep the distinction between simulated query results and real database behavior clear. The helpers cannot verify MySQL syntax, constraints, actual locking, isolation levels, or persistence.
- Keep assertions about business behavior in the test files, not in shared setup code.

See [../README.md](../README.md) for the complete backend test suite overview and execution instructions.
