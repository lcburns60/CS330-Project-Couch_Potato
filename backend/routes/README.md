# Backend Routes

The `backend/routes/` directory contains the Express routers that define the backend's HTTP API. These routers receive requests from the frontend, validate request parameters and bodies, enforce authentication where required, interact with the database or service layer, and return HTTP responses.

Separating routes by functionality keeps the API organized and allows shared authentication, configuration, and service logic to be reused across multiple endpoints. Each router is mounted by the main Express application in `backend/app.js`.

## Directory Contents

| File | Purpose |
| --- | --- |
| [`account.js`](./account.js) | Manages user profiles, profile images, credentials, personal data deletion, and account deletion. |
| [`auth.js`](./auth.js) | Handles account registration, login, session verification, and logout. |
| [`reviews.js`](./reviews.js) | Retrieves, creates, and deletes movie and television reviews. |
| [`titlePrices.js`](./titlePrices.js) | Retrieves pricing and availability information for a specified title through the title pricing service. uses "show" instead of "tv" |
| [`tmdbRoutes.js`](./tmdbRoutes.js) | Provides a backend interface to The Movie Database (TMDB) through the shared TMDB service. |
| [`userMedia.js`](./userMedia.js) | Manages recently viewed titles, favorites, and watchlists for authenticated users. |
| `README.md` | Documents the contents, responsibilities, and endpoints of this directory. |

## API Conventions

All endpoint paths in the following tables are **relative to their router's mount path**. For example, `POST /login` in `auth.js` is accessed as `POST /auth/login`, and `GET /mine` in `reviews.js` is accessed as `GET /reviews/mine`. See `backend/app.js` for the actual mount paths of all routers.

- **Authentication:** Endpoints marked as requiring authentication use `authMiddleware` to verify the session cookie and populate `req.user`. The browser must include credentials when making authenticated cross-origin requests.
- **Request data:** Request bodies are JSON. Query parameters and path parameters are identified separately in the endpoint tables. A dash indicates that no input is required.
- **Media identifiers:** Movies and television shows use TMDB identifiers and a media type of `movie` or `tv`. The media type distinguishes titles that may have the same numeric identifier.
- **Responses:** Successful requests generally return JSON with HTTP status `200`, or `201` when a new account or review is created. Expected errors commonly return an object containing an `error` message.

The authentication requirements below describe checks implemented in the route files themselves; application-level middleware may impose additional requirements.

## File Descriptions

### `account.js`

Provides account management endpoints. All operations require a valid authenticated session and act on the requesting user's own account.

| Method | Relative path | JSON body | Purpose / successful response |
| --- | --- | --- | --- |
| `GET` | `/profile` | — | Returns the user's `bio` and `avatarDataUrl`. |
| `PATCH` | `/profile` | `bio` | Updates the biography and returns the updated profile. |
| `PUT` | `/avatar` | `imageDataUrl` | Uploads or replaces the profile image and returns the updated profile. |
| `DELETE` | `/avatar` | — | Removes the profile image and returns confirmation. |
| `PATCH` | `/username` | `username` | Changes the username and returns updated public user information in `user`. |
| `PATCH` | `/password` | `currentPassword`, `newPassword` | Changes the password and issues a replacement session cookie. |
| `DELETE` | `/data` | `password` | Deletes personal data while preserving the account and credentials. |
| `DELETE` | `/` | `password` | Permanently deletes the account and associated personal data, then clears the session cookie. |

#### Account Management Behavior

- Biographies are limited to 500 UTF-16 code units; an empty string clears the biography. Missing profile images are returned as `null`, and stored images are returned as Base64-encoded JPEG data URLs.
- Image validation is delegated to `services/avatar.js`.
- Usernames are trimmed and must not be empty. Database uniqueness constraints prevent duplicate usernames.
- Password changes require the current password and a different new password of at least eight characters and no more than 72 UTF-8 bytes. New passwords are hashed using bcrypt with a cost factor of 10.
- Password changes increment the stored session version, invalidating older sessions, and issue a replacement session to the requesting client.
- Personal data deletion removes the user's reviews, recently viewed history, favorites, watchlist, biography, and profile image. Full account deletion additionally removes the user record.

#### Security and Data Consistency

The router sets `Cache-Control: no-store` and rejects state-changing requests with an `Origin` header that does not match the configured frontend or backend origin. Requests without an `Origin` header are permitted.

Password changes and both deletion operations share a rate limiter of 20 requests per IP address per 15 minutes. These operations also require password confirmation. Account mutations use `services/accountTransaction.js` to coordinate database changes. Expected account errors, duplicate usernames, and oversized database inputs are translated into HTTP errors; unexpected errors are forwarded to the application's error handler.

### `auth.js`

Handles account creation and authentication. Passwords are stored as bcrypt hashes rather than plaintext, and successful login establishes a session through an HTTP-only cookie named `token`.

| Method | Relative path | Authentication required | JSON body | Purpose / successful response |
| --- | --- | --- | --- | --- |
| `POST` | `/register` | No | `email`, `username`, `password` | Creates a new account; returns `201` with a confirmation message. |
| `POST` | `/login` | No | `username`, `password` | Verifies credentials, sets the session cookie, and returns confirmation. |
| `GET` | `/test` | Yes | — | Returns `{ ok: true, user }` for a valid session. |
| `POST` | `/logout` | No | — | Clears the authentication cookie and returns confirmation. |

Registration validates the email format, trims usernames and email addresses, and checks that passwords contain at least eight characters and no more than 72 UTF-8 bytes. Passwords are hashed using bcrypt with a cost factor of 10. Duplicate usernames or email addresses are rejected with status `409` using database uniqueness constraints.

Login returns the same `401` error for an unknown username and an incorrect password. The authentication token is sent in the cookie rather than the JSON response. Session creation is delegated to `services/session.js`, and cookie options are provided by `config/cookies.js`. Session verification responses are marked `Cache-Control: no-store`.

Registration and login share a rate limiter of 20 requests per IP address per 15 minutes. Logout clears the client's cookie; it does not itself increment the account's session version.

### `reviews.js`

Manages reviews associated with individual movies and television shows. Reviews are stored in the `reviews` table and associated with the user who created them.

| Method | Relative path | Authentication required | Input | Purpose / successful response |
| --- | --- | --- | --- | --- |
| `GET` | `/` | No | Query: `mediaType`, `mediaId` | Returns reviews for a title, newest first. |
| `POST` | `/` | Yes | JSON: `mediaType`, `mediaId`, `mediaTitle` (optional), `title`, `rating`, `text` | Creates a review; returns `201` with the new review ID and confirmation. |
| `GET` | `/mine` | Yes | — | Returns reviews written by the authenticated user, newest first. |
| `DELETE` | `/:id` | Yes | Path: review `id` | Deletes one of the authenticated user's own reviews and returns confirmation. |

Public review results contain `id`, `name`, `title`, `rating`, `text`, and `date`. Personal review results contain `id`, `show`, `mediaType`, `mediaId`, `title`, `rating`, and `text`.

Review creation requires a supported media type, a numeric media ID, a nonempty title of at most 150 characters after trimming, nonempty review text, and a whole-number rating from 1 to 5. The optional media title is trimmed and limited to 255 characters. Review creation uses the shared account transaction service.

Review deletion restricts the SQL query to both the review ID and the authenticated user's ID. A nonexistent review or a review belonging to another user returns `404`.

### `titlePrices.js`

Exports the named `titlePricesRouter` router, which provides pricing and availability information for a specific movie or television show. The router delegates data retrieval and input validation to `getTitlePrices()` in `services/titlePrices.js` rather than implementing pricing logic directly.

| Method | Relative path | Authentication required | Input | Purpose / successful response |
| --- | --- | --- | --- | --- |
| `GET` | `/:mediaType/:tmdbId` | No | Path: `mediaType`, `tmdbId` | Returns the pricing and availability data produced by the service. |

The media type is `movie` or `show`, and `tmdbId` identifies the requested title. A `TypeError` from the service results in status `400`; unexpected failures are logged and return a generic `500` error. The pricing response structure is defined by the service rather than the router.

### `tmdbRoutes.js`

Provides a generic backend interface for requesting TMDB resources. This eliminates the need to define a separate Express route for every supported TMDB resource and allows external API credentials, resource validation, and rate limiting to remain in the backend service layer.

| Method | Relative path | Authentication required | Input | Purpose / successful response |
| --- | --- | --- | --- | --- |
| `GET` | `/{*path}` | No | Resource path and TMDB query parameters | Returns JSON data from the TMDB service. |

Examples of resource paths include `/movie/popular`, `/movie/123`, `/tv/123`, `/search/movie`, `/discover/movie`, and `/genre/movie/list`.

The router extracts the requested resource path and parses the original query string with `URLSearchParams`. This preserves dotted parameter names and duplicate query parameters so the shared `tmdbRequest()` function in `services/tmdbApi.js` can validate them. The generic route does not imply that every TMDB resource is permitted; the service determines which requests are supported.

Known `TmdbError` status codes are preserved, retry delays are forwarded through the `Retry-After` response header when supplied, and status `500` responses use a generic error message.

### `userMedia.js`

Manages the authenticated user's media library. Recently viewed titles, favorites, and watchlist entries are stored in the `user_media` table and distinguished by the `list_type` column.

| Method | Relative path | Input | Purpose / successful response |
| --- | --- | --- | --- |
| `GET` | `/recent` | — | Returns recently viewed titles, newest first. |
| `POST` | `/recent` | JSON: `mediaType`, `mediaId` | Records a viewed title and returns confirmation. |
| `GET` | `/lists/:listType` | Path: `listType` | Returns titles in the selected saved list, newest added first. |
| `GET` | `/membership/:mediaType/:mediaId` | Path: `mediaType`, `mediaId` | Returns independent `favorite` and `watchlist` membership booleans. |
| `PUT` | `/lists/:listType/:mediaType/:mediaId` | Path: `listType`, `mediaType`, `mediaId` | Adds a title to a saved list and returns `{ saved: true }`. |
| `DELETE` | `/lists/:listType/:mediaType/:mediaId` | Path: `listType`, `mediaType`, `mediaId` | Removes a title from a saved list and returns `{ saved: false }`. |

All six endpoints require authentication. The saved-list paths accept `favorite` or `watchlist` as `listType`. Media IDs must be positive integers within the unsigned 32-bit integer range. List retrieval returns arrays of objects containing `mediaType` and `mediaId`; additional title details are retrieved separately.

#### Recently Viewed History

Recently viewed history is limited to 50 titles per user through `RECENT_LIMIT`. Viewing an existing title updates its timestamp instead of creating a duplicate entry. If the history exceeds the limit, the oldest entries are removed.

Recording a view uses a database transaction that locks the user's record, revalidates the account and session version, updates the viewing history, and removes excess entries before committing. This coordinates concurrent updates and prevents partially completed history changes.

#### Favorites and Watchlist

Favorites and watchlist entries are independent. A title can belong to both lists, and removing it from one does not remove it from the other or from viewing history. Unlike recently viewed history, saved-list retrieval has no explicit limit.

Adding and removing saved titles are idempotent operations: adding an already saved title preserves its timestamp, while removing a title that is not present still succeeds. Saved-list additions use the shared account transaction service.

## Shared Dependencies

| Dependency | Purpose |
| --- | --- |
| `express` | Creates routers and provides HTTP request and response handling. |
| `bcryptjs` | Hashes passwords and verifies supplied credentials. |
| `express-rate-limit` | Limits repeated authentication and password-sensitive requests. |
| [`../config/database.js`](../config/database.js) | Provides the shared MySQL connection pool. |
| [`../config/env.js`](../config/env.js) | Provides configuration, including the trusted frontend and backend origins. |
| [`../config/cookies.js`](../config/cookies.js) | Supplies the options used when clearing authentication cookies. |
| [`../middleware/authMiddleware.js`](../middleware/authMiddleware.js) | Verifies authenticated sessions and populates `req.user`. |
| [`../services/session.js`](../services/session.js) | Issues session cookies and exposes public user information. |
| [`../services/accountTransaction.js`](../services/accountTransaction.js) | Coordinates account-related database transactions and provides account-specific errors. |
| [`../services/avatar.js`](../services/avatar.js) | Validates and prepares profile images. |
| [`../services/titlePrices.js`](../services/titlePrices.js) | Retrieves pricing and availability information. |
| [`../services/tmdbApi.js`](../services/tmdbApi.js) | Manages requests to TMDB and provides TMDB-specific errors. |

When adding or modifying routes, keep authentication and ownership checks on the backend, use parameterized SQL for user-supplied values, reuse existing service modules where appropriate, and update the corresponding endpoint documentation and tests.
