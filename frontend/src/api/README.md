# Frontend API

## Overview

The `frontend/src/api/` directory contains the frontend interfaces used to communicate with the application's backend and access media discovery and filtering functionality. These modules centralize endpoint paths, HTTP request handling, authentication credentials, query parameter encoding, and response processing so that React pages, components, and contexts do not need to duplicate this logic.

Requests for external media metadata and pricing are sent to the application's backend rather than directly to external providers. Media filtering is exposed through a facade that connects the filtering core to the backend TMDB proxy.

## Directory structure

```text
src/api/
├── client.js       # Shared HTTP client, authentication, user media, and account APIs
├── mediaFilter.js  # Public interface for discovery and media filtering
├── titlePrices.js  # Title pricing requests
├── tmdbClient.js   # Backend-proxied TMDB metadata requests
└── README.md
```

## Configuration and conventions

The HTTP clients use the Vite environment variable `VITE_API_BASE` to locate the backend. Configure it in the frontend environment before starting the development server or building the application. For example:

```dotenv
VITE_API_BASE=http://localhost:5175
```

Use the actual backend origin for the target environment. Each HTTP client removes a single trailing slash from this value before appending its endpoint path. Because the value is embedded in frontend code by Vite, it is public configuration, not a place to store API keys, tokens, or other secrets. TMDB credentials belong on the backend.

All three HTTP request implementations use `credentials: "include"`, allowing the browser to send session cookies subject to its cookie policies and the backend's CORS configuration. Including credentials does not itself establish an authenticated session or bypass backend authorization.

The HTTP request functions return promises. Callers should handle rejected promises and distinguish failed requests from successful responses containing no results. Where an optional `AbortSignal` is supported, callers can cancel obsolete requests, such as when the user changes a search or navigates away.

### Media identifiers

A TMDB ID identifies a title together with its media type; movie and television IDs are not necessarily unique across types. The pricing API explicitly accepts `movie` and `show`, whereas TMDB television endpoints use `tv`. Convert television media types to `show` at the pricing API boundary. The user-media methods forward the supplied media type and list type without validating them; their accepted values are defined by the backend.

## `client.js`

Provides the shared HTTP request helper and grouped interfaces for authentication, recently viewed titles, saved lists, and account management.

### `ApiError`

```js
new ApiError(message, status, data)
```

Extends JavaScript's `Error` class and preserves details from an unsuccessful backend HTTP response.

| Property / constructor parameter | Type | Description |
| --- | --- | --- |
| `message` | `string` | Backend error message or the fallback message `Request failed`. |
| `status` | `number` | HTTP response status code. |
| `data` | Any | Parsed JSON or text response body. |
| `name` | `string` | Set to `ApiError`. |

Network errors and response-parsing errors are not wrapped in `ApiError`.

### `apiRequest(path, options = {})`

Sends an HTTP request to the configured backend and parses its response.

| Parameter | Type | Description |
| --- | --- | --- |
| `path` | `string` | Backend-relative endpoint beginning with `/`. |
| `options` | `object`, optional | Fetch options. |
| `options.method` | `string`, optional | HTTP method; defaults to GET when omitted. |
| `options.body` | Any, optional | Request body. Truthy non-string bodies are serialized as JSON; strings are passed through unchanged. |
| `options.headers` | `object`, optional | Additional headers. Caller-supplied headers override the default JSON header. |
| `options.signal` | `AbortSignal`, optional | Cancels the request. |

**Returns:** `Promise<any>` resolving to JSON when the response `Content-Type` contains `json`, or text otherwise.

**Errors:** Rejects with `ApiError` when the response has an unsuccessful HTTP status and its body was parsed successfully. Fetch and parsing errors propagate directly. A malformed JSON error response can therefore produce a parsing error rather than an `ApiError`.

The helper always includes browser credentials. It sets `Content-Type: application/json` for a truthy request body unless overridden by the caller. It is intended for JSON-compatible request bodies rather than arbitrary binary or multipart uploads.

```js
import { ApiError, apiRequest } from './client.js';

try {
    const session = await apiRequest('/auth/test');
    console.log(session);
} catch (error) {
    if (error instanceof ApiError && error.status === 401) {
        // Handle an unauthenticated session if the backend returns 401.
    } else {
        throw error;
    }
}
```

Prefer the named interfaces below when a method already exists for an endpoint.

### `authApi`

Provides methods for checking the current browser session, logging in, logging out, and registering accounts.

| Method | HTTP endpoint | Parameters / request body | Description |
| --- | --- | --- | --- |
| `session()` | `GET /auth/test` | None | Checks the current session. |
| `login(credentials)` | `POST /auth/login` | `credentials`: object sent as the JSON body. | Submits login credentials. |
| `logout()` | `POST /auth/logout` | None | Ends the current session. |
| `register(details)` | `POST /auth/register` | `details`: object sent as the JSON body. | Submits new-account details. |

All methods return `Promise<any>` from `apiRequest` and propagate its errors. The backend defines the required credential and registration fields, validation rules, and response schemas. These wrappers do not perform their own validation.

### `userMediaApi`

Provides access to the authenticated user's recently viewed media and saved lists.

| Method | HTTP endpoint | Description |
| --- | --- | --- |
| `getRecent(signal?)` | `GET /user-media/recent` | Retrieves recently viewed titles. |
| `recordView(mediaType, mediaId)` | `POST /user-media/recent` | Records a viewed title using the JSON body `{ mediaType, mediaId }`. |
| `getList(listType, signal?)` | `GET /user-media/lists/:listType` | Retrieves a saved list. |
| `getMembership(mediaType, mediaId, signal?)` | `GET /user-media/membership/:mediaType/:mediaId` | Checks a title's saved-list membership. |
| `addToList(listType, mediaType, mediaId)` | `PUT /user-media/lists/:listType/:mediaType/:mediaId` | Adds a title to the specified list. |
| `removeFromList(listType, mediaType, mediaId)` | `DELETE /user-media/lists/:listType/:mediaType/:mediaId` | Removes a title from the specified list. |

| Parameter | Type | Description |
| --- | --- | --- |
| `listType` | `string` | Saved-list identifier accepted by the backend. |
| `mediaType` | `string` | Media type accepted by the backend. |
| `mediaId` | `number` or `string` | TMDB ID of the title. |
| `signal` | `AbortSignal`, optional | Cancels a supported retrieval request. |

All methods return `Promise<any>` from `apiRequest` and propagate its errors. The list mutations send no request body; their arguments are included in the endpoint path. The wrappers do not manage local React state or validate the supplied path segments.

### `accountApi`

Provides access to the authenticated user's profile and account settings. These methods operate on the current session's account rather than accepting a separate user ID.

| Method | HTTP endpoint | JSON request body | Description |
| --- | --- | --- | --- |
| `getProfile(signal?)` | `GET /account/profile` | None | Retrieves the current user's profile. |
| `updateBio(bio)` | `PATCH /account/profile` | `{ bio }` | Updates the user's biography. |
| `updateAvatar(imageDataUrl)` | `PUT /account/avatar` | `{ imageDataUrl }` | Updates the user's avatar. |
| `removeAvatar()` | `DELETE /account/avatar` | None | Removes the user's avatar. |
| `changeUsername(username)` | `PATCH /account/username` | `{ username }` | Requests a new username. |
| `changePassword(currentPassword, newPassword)` | `PATCH /account/password` | `{ currentPassword, newPassword }` | Changes the user's password. |
| `clearData(password)` | `DELETE /account/data` | `{ password }` | Requests deletion of the user's stored data. |
| `deleteAccount(password)` | `DELETE /account` | `{ password }` | Requests deletion of the user's account. |

| Parameter | Type | Description |
| --- | --- | --- |
| `signal` | `AbortSignal`, optional | Cancels profile retrieval. |
| `bio` | `string` | New biography text. |
| `imageDataUrl` | `string` | Image encoded as a data URL, not a raw file or multipart upload. |
| `username` | `string` | Requested new username. |
| `currentPassword` | `string` | Existing password supplied for verification. |
| `newPassword` | `string` | Requested new password. |
| `password` | `string` | Password supplied for verification of a deletion request. |

All methods return `Promise<any>` from `apiRequest` and propagate its errors. Backend validation, authorization, password verification, and the precise scope of data deletion are defined by the account routes. Clearing stored data and deleting an account are separate operations. User-facing confirmation and updates to local authentication state are the responsibility of the calling code.

## `mediaFilter.js`

Exposes the frontend's media discovery and filtering interface. This module is a facade: it delegates filtering to `../utils/mediaFilterCore.mjs` rather than implementing the filtering algorithms itself.

The module imports `createMediaFilter` and initializes it with the shared `tmdbRequest` function. This dependency injection connects the filtering core to the application's backend TMDB proxy.

```js
import { tmdbRequest } from './tmdbClient.js';
import { createMediaFilter } from '../utils/mediaFilterCore.mjs';

export const {
    filterMedia,
    getFilterOptions,
    getMenuMetadata,
    searchKeywords
} = createMediaFilter(tmdbRequest);
```

### Public exports

| Export | Source | Description |
| --- | --- | --- |
| `filterMedia` | Configured filtering core | Discovers or filters media using the core's implementation. |
| `getFilterOptions` | Configured filtering core | Retrieves available filter options. |
| `getMenuMetadata` | Configured filtering core | Retrieves metadata for the filter menu. |
| `searchKeywords` | Configured filtering core | Searches for keyword options. |
| `categoryFilters` | Direct core re-export | Exposes category-filter definitions. |
| `filterSavedMedia` | Direct core re-export | Exposes filtering for saved media. |

Callers should import these exports from `mediaFilter.js` rather than create another production filtering instance. The argument contracts, return values, defaults, pagination, filtering semantics, and error handling are defined in `../utils/mediaFilterCore.mjs`. Consult that implementation (and the utilities directory documentation) for those details. This facade adds no validation or response transformation of its own.

## `titlePrices.js`

Provides the frontend interface for retrieving a title's pricing information from the application's backend.

### `getTitlePrices(tmdbId, mediaType, { signal } = {})`

| Parameter | Type | Description |
| --- | --- | --- |
| `tmdbId` | `number` or `string` | Positive safe integer TMDB ID, or a string convertible to one. |
| `mediaType` | `"movie"` or `"show"` | Media type expected by the pricing endpoint. The value `tv` is not accepted. |
| `signal` | `AbortSignal`, optional | Cancellation signal supplied in the third argument's options object. |

**HTTP endpoint:** `GET /api/title-prices/:mediaType/:id`

**Returns:** `Promise<any>` resolving to the backend's JSON pricing response. The pricing response schema is defined by the backend.

**Validation and errors:** The ID is converted using `Number()` and checked with `Number.isSafeInteger()` and a positive-value check. The media type must exactly match `movie` or `show`. Invalid arguments reject with `TypeError` before a network request is made. Unsuccessful HTTP responses reject with an ordinary `Error` containing `Failed to load title prices (HTTP <status>)`. Network and JSON-parsing errors propagate directly.

Unlike `apiRequest`, this helper does not expose an `ApiError`, a separate numeric status property, or the backend's error body. It includes browser credentials and forwards the optional cancellation signal.

```js
import { getTitlePrices } from './titlePrices.js';

const moviePrices = await getTitlePrices(550, 'movie');
const showPrices = await getTitlePrices(1399, 'show');
```

## `tmdbClient.js`

Provides a shared client for retrieving metadata from The Movie Database (TMDB) through the application's backend. Routing requests through the backend keeps TMDB authentication credentials out of browser code.

### `tmdbRequest(path, params = {}, { signal } = {})`

| Parameter | Type | Description |
| --- | --- | --- |
| `path` | `string` | TMDB-relative endpoint without a leading slash, such as `movie/now_playing`. |
| `params` | `object`, optional | Query parameters to include in the request. |
| `signal` | `AbortSignal`, optional | Cancellation signal supplied in the third argument's options object. |

**HTTP endpoint:** `GET /api/tmdb/:path`, with an optional query string.

The function uses `URLSearchParams` to encode query parameters. Values equal to `undefined`, `null`, or an empty string are omitted. Other values are converted using `String()`, including `0` and `false`. The query string is appended only when at least one parameter remains. The path is appended as supplied, so callers must follow the path convention.

**Returns:** `Promise<any>` resolving to JSON returned by the backend TMDB proxy.

**Errors:** Unsuccessful HTTP responses reject with an ordinary `Error` whose message is the backend's JSON `error` value, if available, or `TMDB request failed: HTTP <status>`. The error also contains:

| Property | Type | Description |
| --- | --- | --- |
| `status` | `number` | HTTP response status code. |
| `retryAfter` | `string` or `null` | Raw `Retry-After` response header, if present and accessible to the browser. |

Network and successful-response parsing errors propagate directly. The helper does not retry requests automatically or implement client-side rate limiting; callers can use the error metadata when handling rate limits.

```js
import { tmdbRequest } from './tmdbClient.js';

const controller = new AbortController();
const results = await tmdbRequest(
    'search/movie',
    { query: 'Example', page: 1 },
    { signal: controller.signal }
);
```

## Error handling reference

| Interface | HTTP failure behavior | Successful response |
| --- | --- | --- |
| `apiRequest`, `authApi`, `userMediaApi`, `accountApi` | `ApiError` with `status` and `data`, provided response parsing succeeds. | Parsed JSON or text. |
| `getTitlePrices` | Ordinary `Error` with the HTTP status in its message. | JSON. |
| `tmdbRequest` | Ordinary `Error` with `status` and `retryAfter` properties. | JSON. |
| Media-filter exports | Determined by the filtering core and its dependencies. | Determined by the filtering core. |

Do not assume all HTTP clients throw `ApiError`. Treat request cancellation separately from an ordinary API failure when appropriate, and do not interpret an unsuccessful request as an empty set of titles or prices.

## Maintenance guidelines

- Add new authentication, user-media, or account endpoint wrappers to the corresponding interface in `client.js`; reuse `apiRequest` where its response and request conventions are appropriate.
- Use `tmdbRequest` for TMDB metadata instead of calling TMDB directly from frontend code. Never include external API credentials in `VITE_` environment variables.
- Keep pricing-specific media-type conversion explicit at the pricing API boundary.
- Implement filtering changes in `../utils/mediaFilterCore.mjs`; keep `mediaFilter.js` focused on configuring and exposing that core.
- Keep endpoint paths, request fields, validation, and error handling synchronized with backend routes and associated tests. Update this README whenever the public frontend interfaces change.
- When extending request handling, test successful responses, invalid input, HTTP failures, cancellation where supported, and appropriate handling of network errors. Avoid logging credentials, passwords, or other sensitive account data.

The frontend API modules describe how requests are made, not the complete backend contract. Refer to the backend route documentation for exact response schemas, accepted list identifiers, authorization requirements, validation rules, and status codes.
