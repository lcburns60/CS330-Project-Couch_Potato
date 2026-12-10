# Backend Configuration

The `backend/config/` directory contains shared configuration files used to initialize and operate the backend. These files centralize environment variables, establish the MySQL database connection, and determine authentication cookie settings. Keeping configuration separate from routes and services makes the backend easier to maintain, test, and deploy across different environments.

## Directory Contents

| File | Purpose |
| --- | --- |
| `env.js` | Loads and validates environment variables and exports a shared configuration object. |
| `database.js` | Creates and exports a reusable MySQL connection pool with TLS encryption. |
| `cookies.js` | Determines authentication cookie settings based on the configured frontend and backend domains. |
| `DigiCertGlobalRootG2.crt.pem` | Contains the DigiCert Global Root G2 certificate, which can be used to establish trust when verifying TLS certificates. |
| `README.md` | Documents the contents and purpose of this directory. |

## File Descriptions

### `env.js`

Loads environment variables from `backend/.env` when the file exists. Variables may also be supplied directly by the hosting environment, allowing the backend to run locally or on a cloud server without changing its source code.

The module validates all required variables, removes surrounding whitespace, and verifies that numeric configuration values are positive integers. Missing or invalid required values cause an error during initialization. The resulting configuration object and its nested objects are frozen to prevent accidental modification at runtime.

Other backend modules import this configuration object rather than reading environment variables independently.

#### Required Environment Variables

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Identifies the backend's execution environment, such as `development`, `production`, or `test`. |
| `PORT` | Port on which the backend server listens. |
| `FRONTEND_URL` | URL of the frontend application. |
| `BACKEND_URL` | URL of the backend application. |
| `JWT_SECRET` | Secret used for JSON Web Token (JWT) authentication. |
| `TMDB_READ_ACCESS_TOKEN` | Read access token for The Movie Database (TMDB) API. |
| `WATCHMODE_API_KEY` | API key for the Watchmode API. |
| `DB_HOST` | MySQL database server hostname. |
| `DB_USER` | MySQL database username. |
| `DB_PASSWORD` | MySQL database password. |
| `DB_NAME` | Name of the MySQL database. |
| `DB_PORT` | Port on which the MySQL database server listens. |

All variables listed above are required by the current implementation. Credentials, API keys, and JWT secrets should not be committed to the repository.

### `database.js`

Uses `mysql2/promise` and the settings exported by `env.js` to create a shared MySQL connection pool. The pool allows routes and other backend modules to reuse database connections rather than establish a new connection for every request.

The pool supports up to 10 simultaneous connections, queues requests when connections are unavailable, and uses TLS with certificate verification enabled. Outside the test environment, the module also checks the database connection during initialization and logs whether the connection succeeds or fails. This startup check is skipped when `NODE_ENV` is set to `test`.

### `cookies.js`

Exports `authCookieOptions()`, which uses the `tldts` package to compare the domains of the configured frontend and backend URLs. The function returns cookie options appropriate for same-site or cross-site authentication.

| Cookie option | Matching domains | Different domains |
| --- | --- | --- |
| `httpOnly` | `true` | `true` |
| `secure` | `false` | `true` |
| `sameSite` | `lax` | `none` |
| `partitioned` | Not specified | `true` |

These settings support authentication in different deployment configurations while preventing client-side JavaScript from directly accessing authentication cookies. Cross-site cookie settings require HTTPS in normal browser deployments.

### `DigiCertGlobalRootG2.crt.pem`

Contains a public root certificate in PEM format. Root certificates can be used to verify the trust chain of a server's TLS certificate, such as when connecting to a cloud-hosted database.

The current `database.js` implementation enables TLS certificate verification but does not explicitly load this certificate file. The certificate is not a private key or database credential.
