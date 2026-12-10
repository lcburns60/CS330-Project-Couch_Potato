# Frontend utilities

The `frontend/src/utils/` directory contains shared filtering algorithms, discovery state and session-storage helpers, review requests, and React hooks. These modules separate reusable behavior from page and component rendering. The `.mjs` modules are independent of React; the `use*.js` modules manage React state and effects.

## Directory structure

| File | Responsibility |
| --- | --- |
| `discoverySession.mjs` | Route-specific session storage and discovery result cache validation. |
| `discoveryState.mjs` | UI filter normalization, category presets, draft validation, option merging, and deduplication. |
| `mediaFilterCore.mjs` | Transport-independent discovery, search, metadata retrieval, and saved-media filtering. |
| `reviews.js` | Backend review retrieval, submission, and deletion. |
| `useDiscovery.js` | Discovery filter, query, category, and streaming-directory state. |
| `useLandingSections.js` | Loading default movie and television sections. |
| `useMediaLists.js` | Title-specific favorite and watchlist controls. |
| `useRecentlyViewed.js` | Account-specific viewing history retrieval and title hydration. |

## Architecture and conventions

- `api/mediaFilter.js` is the frontend-facing adapter for the filtering core; the core receives an injected request function instead of importing an HTTP client.
- `discoveryState.mjs` converts UI state into the core's request format. `useDiscovery.js` connects that state to React and session storage.
- Hooks that require authentication or saved-list state consume the providers in `../context/`. They do not create independent authentication or membership stores.
- TMDB title identity is the combination of media type and ID, not the numeric ID alone. Movie and TV IDs may overlap.
- TMDB media types are `movie`, `tv`, and, where supported, `person`. People are excluded from title-only operations.
- Availability and age-certification filtering are US-only. Metadata language defaults to `en-US` where supported; it is distinct from a title's original language.
- Asynchronous utilities propagate request errors unless a specific recovery strategy is documented. Cancellation uses `AbortSignal` where supported.

## `discoverySession.mjs`

Stores discovery settings and results in browser `sessionStorage`. Storage is best-effort: malformed JSON, blocked storage, quota limits, and missing storage must not prevent discovery from functioning. Settings and results are separated by route rather than maintained as an unlimited search history.

### Public interface

| Export | Parameters | Return value and behavior |
| --- | --- | --- |
| `RESULT_TTL_MS` | — | Number: `900000` milliseconds (15 minutes). Applies to cached results, not settings. |
| `sessionKey(pathname, kind)` | Route pathname and record kind, normally `settings` or `results`. | String in the form `discovery:v1:<pathname>:<kind>`. |
| `readSession(key)` | Storage key. | Parsed JSON value, or `null` when reading/parsing fails or the key is absent. |
| `writeSession(key, value)` | Storage key and JSON-serializable value. | `void`; silently ignores serialization or storage errors. |
| `removeSession(key)` | Storage key. | `void`; silently ignores removal errors. |
| `readResults(key, requestKey, now = Date.now())` | Storage key, serialized request identifier, optional current timestamp in milliseconds. | Cached snapshot or `null` if invalid, expired, or associated with another request. |

A result snapshot has the following structure:

```js
{
    requestKey: "serialized request identifier",
    savedAt: Date.now(),
    items: [],
    pageInfo: { /* pagination state supplied by the consumer */ }
}
```

`readResults` checks request-key equality, a finite timestamp that is not in the future, an age strictly less than the TTL, an array-valued `items` field, and a truthy `pageInfo`. It does not deeply validate the pagination object or individual items. The optional `now` argument supports deterministic expiration tests.

```js
const key = sessionKey("/search", "settings");
writeSession(key, { filters: {}, query: "robot", streaming: false });
const settings = readSession(key);
```

## `discoveryState.mjs`

Pure helpers shared by discovery controls and their consumers. This module imports `categoryFilters` from the filtering core but performs no network requests or React state updates.

### Constants

| Export | Value |
| --- | --- |
| `QUICK_CATEGORIES` | `Movies`, `TV`, `New & Popular`, `Comedy`, `Horror`. |
| `DEFAULT_TYPES` | `['movie', 'tv']`. |

Streaming Services is handled as a separate UI mode by `useDiscovery`, not as a member of `QUICK_CATEGORIES`.

### Public interface

| Function | Parameters | Return value and behavior |
| --- | --- | --- |
| `normalizeFilters(input = {})` | UI filter object. | Compact object with defaults and empty values omitted, duplicate selections removed, arrays sorted, and numeric fields converted to numbers. |
| `quickFilters(category, now = new Date())` | Category name and optional reference date. | Normalized preset generated by `categoryFilters`; unknown categories propagate a `RangeError`. |
| `activeQuickCategory(filters, now = new Date())` | Current filters and optional date. | Exact matching preset name or `null`; compares serialized normalized objects, excluding search text. |
| `hasFilters(filters)` | Current filter object. | Boolean indicating whether normalized nondefault filters exist. |
| `filtersForRequest(filters, query = '')` | UI filters and search string. | Request object with trimmed `query` and keyword objects converted to `keywordIds`. |
| `validateDraft(filters, query = '')` | Draft UI filters and current search text. | First validation error as a string, or `''` when valid. |
| `mergeOptions(options, field, idKey, labelKey)` | Metadata grouped by type, collection name, ID property, and label property. | Alphabetically sorted `{id, label, logo, types}` objects, merging matching IDs across movie and TV. |
| `appendUnique(previous, next)` | Existing and new result arrays. | New array retaining existing entries and appending only unseen `media_type:id` combinations. |

### UI filter representation

`normalizeFilters` omits default media types and `sort: 'auto'`, preserves zero for numeric fields, and retains nonempty date, language, and certification strings. It deduplicates and sorts media types, genre IDs, provider IDs, and offer types. Keyword selections use `{id, name}` objects; IDs are converted to numbers, names to strings, duplicate IDs are collapsed (last entry wins), and the resulting objects are sorted numerically by ID. Normalization is not full validation.

`validateDraft` checks that at least one media type is selected; person-only searches require a query and disallow title-specific filters and rating/newest sorting. It also checks date ordering, rating limits (0–10), runtime limits (positive safe integers), minimum/maximum ordering, certification format and selected type, keyword IDs, and nonnegative integer minimum votes. Full date and supported-enum validation is performed by the core.

```js
const draft = {
    mediaTypes: ['movie'],
    minRating: '6',
    maxRating: '9',
    keywords: [{ id: 123, name: 'example keyword' }]
};
if (!validateDraft(draft, 'robot')) {
    const request = filtersForRequest(draft, ' robot ');
    // { mediaTypes: ['movie'], minRating: 6, maxRating: 9,
    //   keywordIds: [123], query: 'robot' }
}
```

## `mediaFilterCore.mjs`

Provides discovery and local filtering without React or a dependency on a specific HTTP client. The public interface consists of `categoryFilters`, `filterSavedMedia`, and `createMediaFilter`. The factory returns four asynchronous methods for discovery and filter-menu metadata.

### Filter option contract

The following options are used by `filterMedia(options, requestOptions)` and, where applicable, `filterSavedMedia(items, options)`.

| Option | Type / default | Meaning and constraints |
| --- | --- | --- |
| `query` | String / `''` | Trimmed text search; an empty query uses discovery for remote requests. |
| `mediaTypes` | String array / `['movie', 'tv']` | Supported types: `movie`, `tv`, `person`. Saved-media filtering only accepts titles as candidates. |
| `page` | Integer / `1` | Remote page number, 1–500 inclusive. |
| `genreIds` | Array / `[]` | Positive safe integer IDs, or values convertible to those IDs. |
| `providerIds` | Array / `[]` | Selected TMDB watch-provider IDs, same validation as genre IDs. |
| `offerTypes` | String array / `[]` | Supported values: `flatrate`, `free`, `ads`, `rent`, `buy`. |
| `fromDate`, `toDate` | Optional strings | Valid UTC calendar dates formatted `YYYY-MM-DD`; inclusive lower and upper bounds. |
| `minRating`, `maxRating` | Optional numbers | Inclusive bounds, 0–10. Minimum must not exceed maximum. |
| `minVotes` | Optional number | Nonnegative integer vote-count threshold. |
| `originalLanguage` | Optional string | Original-language code. |
| `minRuntime`, `maxRuntime` | Optional numbers | Positive safe integers in minutes, inclusive; minimum must not exceed maximum. |
| `keywordIds` | Array / `[]` | Positive safe integer keyword IDs. UI keyword objects must be converted before calling the core. |
| `certification` | Optional string | `movie:<rating>` or `tv:<rating>`, e.g. `movie:PG-13`. The type must be selected; labels use uppercase letters, digits, or hyphens. |
| `sort` | Optional string | `relevance`, `popularity`, `rating`, or `newest`. Remote default is relevance with a query, popularity otherwise. Local saved filtering defaults to preserving list order. |
| `language` | String / `en-US` | TMDB response/metadata language for remote search and discovery. |
| `totalPagesByType` | Optional object | Previously reported per-type page limits for remote pagination. |

Numeric bounds must already be numbers; the UI normalization helper performs conversion. The core deduplicates ID selections and validates supported types, page numbers, offer types, sort modes, dates, bounds, and certifications. Invalid ID arrays throw `TypeError`; invalid supported values and ranges generally throw `RangeError`. `auto` is a UI-only sorting value and should be omitted from core requests. The region is fixed to `US`, not a configurable option.

### `categoryFilters(category, now = new Date())`

Returns an object containing the quick-category preset. A missing, null, or empty category returns `{}`; an unknown category throws `RangeError`.

| Category | Preset |
| --- | --- |
| Movies | `{ mediaTypes: ['movie'] }` |
| TV | `{ mediaTypes: ['tv'] }` |
| Comedy | `{ genreIds: [35] }` |
| Horror | `{ mediaTypes: ['movie'], genreIds: [27] }` |
| Streaming Services | `{ offerTypes: ['flatrate'] }` (core preset; the UI instead toggles its streaming directory). |
| New & Popular | UTC date range from 90 days before `now` through `now`, sorted by popularity. |

### `filterSavedMedia(items, options = {})`

Synchronously filters and sorts an array of already hydrated saved titles. Returns a new matching array; does not make network requests or modify the input array. Rejects invalid filter options through the same normalization rules used by discovery.

The input must contain the details needed for active filters:

| Criterion | Expected fields |
| --- | --- |
| Identity/type | `id`, `media_type` (`movie` or `tv`). |
| Text | `title`, `name`, `original_title`, `original_name`; case-insensitive substring matching across these fields. |
| Genre | `genre_ids` or `genres` array containing objects with `id`. |
| Dates, ratings, votes, language | `release_date` or `first_air_date`, `vote_average`, `vote_count`, `original_language`. |
| Runtime | `runtime` for movies; `episode_run_time` array for TV. |
| Keywords | `keywords.keywords` or `keywords.results`, containing objects with `id`. |
| Certification | `release_dates.results` for movies; `content_ratings.results` for TV. |
| Availability | `item['watch/providers'].results.US`, grouped by offer type. |
| Sorting | `popularity`, `vote_average`, or release/first-air date as applicable. |

Missing data required by a selected filter generally prevents a match. Automatic or relevance sorting preserves saved-list order, with duplicate identities removed by the merge helper. Explicit sorting applies to the entire matching collection. Pagination options are not used to slice saved items.

### `createMediaFilter(request)`

Creates a filtering API using an injected asynchronous transport. The expected signature is:

```js
request(path, params, { signal }) // Promise resolving to parsed response data
```

The function must accept TMDB-relative endpoint paths, query parameters, and an optional `AbortSignal`. This dependency injection allows tests to supply a fake transport without contacting TMDB. The production adapter can supply the frontend TMDB client.

#### Factory methods

| Method | Parameters | Resolves to |
| --- | --- | --- |
| `filterMedia(options = {}, { signal } = {})` | Filter options, optional cancellation signal. | `{ results, page, hasMore, nextPage, totalPagesByType }`. |
| `getFilterOptions({ language = 'en-US' } = {}, { signal } = {})` | Metadata language, optional cancellation signal. | `{ movie: { genres, providers }, tv: { genres, providers } }`. |
| `getMenuMetadata({ signal } = {})` | Optional cancellation signal. | `{ languages, certifications: { movie, tv } }`; languages are `{id, label}` pairs with English names sorted alphabetically. Certification arrays are US TMDB entries. |
| `searchKeywords(query, page = 1, { signal } = {})` | Keyword search string, page, optional cancellation signal. | TMDB keyword search response; whitespace-only text resolves to `{ results: [], total_pages: 0 }` without a request. |

All methods reject if their underlying requests fail; `filterMedia` also rejects invalid options or detected cancellation. Cancellation depends on the transport honoring the provided signal.

#### Remote request flow

1. Normalize and validate the filters. Determine eligible media types; people require an explicit selection, nonempty text, and no title-specific filters. A certification restricts results to its associated title type.
2. Skip endpoints whose previously reported page limit is below the requested page. Request remaining media types concurrently.
3. Use `search/<type>` when text exists, otherwise `discover/<type>`. Both request `include_adult: false`. Discovery sends filters to TMDB; text search applies title-summary checks locally.
4. Merge type-specific result groups, assign `media_type`, deduplicate by type/ID, and apply the requested page-level sorting.
5. Request additional details for local checks when necessary, preserving candidate order. Return matching items and per-type pagination limits.

#### Endpoint and parameter mapping

| Operation | TMDB-relative path / parameters |
| --- | --- |
| Search | `search/movie`, `search/tv`, `search/person`; `query`, `page`, `language`, `include_adult`. |
| Discovery | `discover/movie`, `discover/tv`; `page`, `language`, `include_adult`, `sort_by`, plus selected filters. |
| Genre choices | `genre/movie/list`, `genre/tv/list`; `language`. |
| Provider choices | `watch/providers/movie`, `watch/providers/tv`; `language`, `watch_region: 'US'`. |
| Language choices | `configuration/languages`. |
| Certification choices | `certification/movie/list`, `certification/tv/list`; reads US arrays. |
| Keyword search | `search/keyword`; `query`, `page`. |
| Provider-only detail | `<type>/<id>/watch/providers`. |
| Combined detail | `<type>/<id>`; optional `append_to_response` for `keywords`, `release_dates` or `content_ratings`, and `watch/providers`. |

Discovery maps genres, providers, offer types, and keywords to pipe-separated `with_genres`, `with_watch_providers`, `with_watch_monetization_types`, and `with_keywords` parameters. It sends `watch_region: 'US'` for availability, `primary_release_date.gte/lte` for movies or `first_air_date.gte/lte` for TV, `vote_average.gte/lte`, `vote_count.gte`, `with_runtime.gte/lte`, and `with_original_language`. Movie certification is sent with `certification`, `certification_country: 'US'`, and `region: 'US'`; TV certification is checked locally. Undefined parameters are omitted.

### Matching semantics

| Criterion | Local matching behavior |
| --- | --- |
| Multiple genres | OR: any selected genre may match. |
| Multiple keywords | OR: any selected keyword may match. |
| Provider and offer type | OR within each selected group, AND between groups: at least one US offer must satisfy both groups. An empty group is unrestricted. |
| Rating range | AND: rating must satisfy both inclusive bounds when supplied. |
| Date range | AND: release or first-air date must satisfy both inclusive bounds. |
| Runtime range | AND: a movie duration, or at least one reported TV episode duration, must satisfy both bounds simultaneously. Zero or unknown durations do not match. |
| Certification | Exact US rating/certification match for the selected title type. |
| Different criteria | AND: all active applicable criteria must pass. |

These are the explicit local matching rules. For discovery without text, the core delegates most filters to TMDB using the query parameters above; it does not independently recheck every remote match. Consequently, differences in TMDB data or endpoint behavior can affect results.

### Detail requests and concurrency

Text search requires extra detail requests for runtime, keywords, certifications, or availability when selected. Discovery without text requires local details for TV certifications; other filters are sent to the discovery endpoint. `filterDetails` performs at most four candidate detail lookups concurrently per invocation. Provider-only checks use the smaller watch-provider endpoint; combined checks append related resources to a single title-detail request. Workers store matches by original index to preserve order. An error stops scheduling further lookups and rejects the operation; already-running requests are not automatically canceled by that error. The caller can cancel through its signal.

### Sorting and pagination

- Remote relevance interleaves type-specific results, preserving each endpoint's ordering. Without search text, relevance falls back to popularity.
- Explicit remote popularity, rating, and newest sorts apply to the merged current page only. Appending pages does not guarantee globally sorted results.
- Local saved-media explicit sorting applies to the whole matching collection.
- `totalPagesByType` is carried forward, capped at 500 per type. `hasMore` is true if any eligible endpoint has more pages; `nextPage` is the following page number or `null`.
- A page can contain zero matching results while `hasMore` is still true. Consumers must not equate an empty filtered page with exhausted results.

```js
import { createMediaFilter } from './mediaFilterCore.mjs';
import { tmdbRequest } from '../api/tmdbClient.js';

const { filterMedia } = createMediaFilter(tmdbRequest);
const controller = new AbortController();
const first = await filterMedia({
    query: 'robot', mediaTypes: ['movie'], minRating: 6, maxRating: 9
}, { signal: controller.signal });
if (first.hasMore) {
    const next = await filterMedia({
        query: 'robot', mediaTypes: ['movie'], minRating: 6, maxRating: 9,
        page: first.nextPage, totalPagesByType: first.totalPagesByType
    }, { signal: controller.signal });
}
```

### Internal helpers

| Helper | Responsibility |
| --- | --- |
| `dateOf`, `dateKey`, `isoDate`, `unique` | Extract title dates, choose the discovery date prefix, format UTC dates, deduplicate values. |
| `ids`, `normalize` | Validate IDs and normalize full request options; derive title-only and availability flags. |
| `discoverParams` | Build TMDB discovery query parameters and map sorting. |
| `matchesTitle` | Check summary genre, date, rating, vote, and language criteria. |
| `matchesAvailability`, `matchesRuntime`, `matchesCertification` | Apply local detail-based checks. |
| `filterDetails` | Retrieve missing details with bounded concurrency and apply local checks. |
| `merge` | Interleave, deduplicate, and optionally sort result groups. |

## `reviews.js`

Provides review-specific HTTP utilities using the backend base URL from `import.meta.env.VITE_API_BASE`, falling back to an empty string (same-origin relative requests). All requests include `credentials: 'include'` so browser-managed authentication cookies can accompany requests. This module currently uses `fetch` directly rather than the shared `apiRequest` helper.

### Public interface

| Function | HTTP endpoint | Return value |
| --- | --- | --- |
| `loadReviews(mediaType, mediaId)` | `GET /reviews?mediaType=...&mediaId=...` | `Promise<Object[]>`: reviews for the specified title. |
| `saveReview(review)` | `POST /reviews` | `Promise<Object>`: parsed backend submission response. |
| `loadMyReviews()` | `GET /reviews/mine` | `Promise<Object[]>`: reviews submitted by the authenticated user. |
| `deleteReview(id)` | `DELETE /reviews/:id` | `Promise<void>`: resolves after successful deletion. |

`mediaType` is `movie` or `tv`; `mediaId` is a TMDB identifier (number or string). The `id` argument to `deleteReview` identifies an application review record, not a TMDB title.

The `saveReview` argument is an object serialized as JSON with the following fields:

| Property | Type | Description |
| --- | --- | --- |
| `mediaType` | String | `movie` or `tv`. |
| `mediaId` | Number or string | TMDB title ID. |
| `mediaTitle` | String | Display name of the title. |
| `title` | String | Review heading. |
| `rating` | Number | User-assigned rating. |
| `text` | String | Review body. |

The POST request sets `Content-Type: application/json`. These wrappers do not perform input validation or enforce ownership; the backend must handle those responsibilities. Response object details depend on the backend contract.

### Errors

Non-successful HTTP responses reject with an `Error`. The private `readError(res, fallback)` helper tries to parse the response JSON and use its `error` property, otherwise returning the supplied fallback message. `saveReview` and `loadMyReviews` give specific login-required messages for HTTP 401. Network failures and unsuccessful JSON parsing on successful responses also reject. Deletion does not parse the success body. The functions do not currently accept an `AbortSignal`.

```js
import { loadReviews, saveReview } from './reviews.js';

const reviews = await loadReviews('movie', 123);
await saveReview({
    mediaType: 'movie', mediaId: 123, mediaTitle: 'Example movie',
    title: 'My review', rating: 4, text: 'An enjoyable film.'
});
```

## `useDiscovery.js`

Default-exported React hook: `useDiscovery()`.

Requires a React Router context because it calls `useLocation()`. Initializes filters, query, and streaming mode from the current route's `settings` session record, normalizes restored filters, and falls back to empty settings if restoration fails. Persists changes through an effect. It supplies state and request options to discovery consumers; it does not fetch media directly.

### Returned properties

| Property | Type / behavior |
| --- | --- |
| `filters` | Object: normalized UI filters. |
| `query` | String: current submitted search text. |
| `streaming` | Boolean: whether the streaming service directory is selected. |
| `activeCategory` | String or `null`: Streaming Services in streaming mode, otherwise the exact matching quick preset. |
| `isFiltered` | Boolean: true when the query is nonempty or nondefault filters are present; streaming mode alone does not count. |
| `request` | Object: result of `filtersForRequest(filters, query)`. |
| `applyFilters(next)` | Normalizes and applies the supplied filter object; exits streaming mode. Returns `void`. |
| `selectCategory(category)` | Toggles Streaming Services mode, or applies a quick preset. Selecting the already active preset outside streaming mode clears filters. Preserves the query. Returns `void`. |
| `search(text)` | Trims and stores the string, preserves filters, and exits streaming mode. Returns `void`. |
| `clearAll()` | Removes the current route's cached results, clears filters and query, and disables streaming mode. Returns `void`. |

The settings record remains in storage after `clearAll`; the persistence effect writes the reset state. The initial session read happens once per hook mount, not on every pathname change.

```jsx
const discovery = useDiscovery();
discovery.search('robot'); // Call from an event handler, not during rendering.
```

Dependencies: React (`useState`, `useEffect`), React Router (`useLocation`), `discoverySession.mjs`, and `discoveryState.mjs`.

## `useLandingSections.js`

Default-exported React hook: `useLandingSections(definitions)`.

Retrieves default landing-page sections independently of discovery filters. The input is an array of section definitions:

| Field | Type | Description |
| --- | --- | --- |
| `title` | String | Section heading and internal key for loaded items. |
| `path` | Optional string | TMDB-relative endpoint path. Omit to create a section without a request. |
| `type` | Optional string | Fallback media type when an item lacks `media_type`. |

Returns `{ sections, errors }`, where `sections` is an ordered array of `{ title, items }` objects and `errors` is an array of section-prefixed error messages. Initially each section without loaded data has an empty array. Requests start independently for each definition with a path. Each successful response supplies `data.results`, assigns missing media types from `type`, and retains only movies and TV shows. Failures do not prevent other sections from loading.

The effect creates one `AbortController` for its requests and cancels them on cleanup when `definitions` changes or the consuming component unmounts. A stable definitions array (module-level constant or memoized value) avoids unnecessary requests. Section titles should be unique because items are stored by title. The hook does not expose a loading flag or clear previously loaded items and errors when definitions change.

```jsx
const SECTIONS = [
    { title: 'Now Playing', path: 'movie/now_playing', type: 'movie' },
    { title: 'Trending', path: 'trending/all/week' }
];

function Landing() {
    const { sections, errors } = useLandingSections(SECTIONS);
    // Render sections and any errors.
    return null;
}
```

Dependencies: React and `../api/tmdbClient.js`.

## `useMediaLists.js`

Default-exported React hook: `useMediaLists(userId, mediaType, mediaId)`.

Provides title-specific favorite and watchlist controls using `MediaListsContext`. Requires the saved-list provider hierarchy; authentication and list persistence are managed elsewhere. Accepts a current user ID (number, string, null, or undefined), title type (`movie` or `tv`), and TMDB ID (number or string).

### Returned properties

| Property | Type / behavior |
| --- | --- |
| `bookmarked` | Boolean: enabled and present in the shared `favorite` membership set. |
| `watchlisted` | Boolean: enabled and present in the shared `watchlist` membership set. |
| `disabled` | Boolean: true when not enabled or either list operation for this title is pending. |
| `message` | String: shared context error, if present, otherwise the matching title/account operation message or `''`. |
| `error` | String: matching local operation error or `''`. Does not include the shared context error. |
| `toggle(listType)` | `Promise<void>`: toggles `favorite` or `watchlist` membership and updates local feedback. |

Controls are enabled only for a truthy user ID, ready saved-list state, and a supported title type. Either pending list operation for the title disables both controls. The hook creates a composite status key from the user ID and the `mediaKey` provided by the context so messages do not appear on unrelated titles or accounts.

`toggle` skips work when disabled or saving, delegates to the context, and ignores a `null` result. A boolean result produces an added/removed message. Rejected operations are caught and converted to feedback rather than rethrown. Actual membership updates, request locking, and ID validation belong to `MediaListsContext`.

```jsx
function FavoriteButton({ userId, mediaType, mediaId }) {
    const { bookmarked, disabled, toggle } = useMediaLists(userId, mediaType, mediaId);
    return (
        <button disabled={disabled} onClick={() => toggle('favorite')}>
            {bookmarked ? 'Remove favorite' : 'Add favorite'}
        </button>
    );
}
```

Dependencies: React (`useState`) and `../context/MediaListsContext.jsx` (`mediaKey`, `useSavedLists`).

## `useRecentlyViewed.js`

Default-exported React hook: `useRecentlyViewed()`.

Requires `AuthProvider` through `useAuth()`. Retrieves the current user's viewing history with `userMediaApi.getRecent(signal)` and hydrates each history entry from TMDB. The expected history entry contains `mediaType` and `mediaId`.

### Returned properties

| Property | Type / behavior |
| --- | --- |
| `items` | Object array: successfully hydrated TMDB details, with `media_type` assigned from the history entry. |
| `error` | String or `null`: history-loading error for the current account, otherwise `null`. |
| `authenticated` | Boolean: whether the current user has a truthy ID. |

### Retrieval and lifecycle

1. Reset history when the account ID changes; skip requests when logged out.
2. Retrieve history entries from the backend.
3. Process entries in consecutive batches of `BATCH_SIZE = 10`, requesting `<mediaType>/<mediaId>` concurrently within each batch. Wait for a batch to settle before starting the next one.
4. Use `Promise.allSettled` to retain successful details in original history order and silently skip failed title requests. Publish a copied accumulated array after every batch.
5. On a history retrieval failure, clear the items and expose the error message. Cancel outstanding requests on account changes or unmount.

The return value is gated by the account ID associated with the stored history, preventing previous-account data from briefly appearing while the effect resets. This hook does not record views, expose a loading flag, or provide a Load More method. The batch size controls hydration concurrency, not UI pagination; all returned history entries are processed automatically.

```jsx
const { items, error, authenticated } = useRecentlyViewed();
```

Dependencies: React, `../api/client.js` (`userMediaApi`), `../api/tmdbClient.js`, and `../context/AuthContext.jsx`.

## Maintenance guidelines

- Keep filtering behavior centralized in the core and avoid duplicating matching rules in components. When introducing a new filter, update UI normalization, draft validation, request conversion, core validation, TMDB parameter mapping, and local matching as appropriate.
- Test the pure `.mjs` modules independently using an injected mock request function and deterministic reference dates/timestamps. Useful regression cases include range intersections, multiple selections, person eligibility, missing detail fields, empty-but-not-exhausted pages, cancellation, and per-type pagination.
- Preserve cancellation and account isolation in hooks that make asynchronous requests. Keep the distinction between hydration batches and displayed pages.
- Keep route-scoped session storage limited to non-sensitive discovery data; do not store credentials or authentication secrets in these records. Consider updating the storage key version if the record format changes incompatibly.
- Consider migrating `reviews.js` to the shared API client, as its source header already suggests. Preserve endpoint-specific login feedback and successful deletion behavior when doing so.

## Potential improvements

| Location | Observation |
| --- | --- |
| `useLandingSections.js` | Changing definitions can retain stale results for reused titles and accumulate old errors; resetting or scoping state to the active definitions would make reload behavior clearer. |
| `useDiscovery.js` | If the same hook instance survives a route change, it writes existing state to the new route's settings key instead of rehydrating that route's settings. Verify whether consuming routes remount before changing this behavior. |
| `reviews.js` | Direct `fetch` duplicates shared client functionality; a trailing slash in `VITE_API_BASE` is not removed, and cancellation is not exposed. |
| `useRecentlyViewed.js` | Failed individual title lookups are silently skipped. If every detail lookup fails, the consumer receives an empty history with no error; a partial-failure indicator could help distinguish outages from empty history. |
| `mediaFilterCore.mjs` | Explicit sorting of remote results is page-local, and discovery delegates most filtering to TMDB. Document these limitations in the UI if globally sorted or locally verified results become a requirement. |
| `discoverySession.mjs` | Cache validation only checks that `pageInfo` is truthy; stricter shape validation could guard against obsolete or corrupted pagination records. |
