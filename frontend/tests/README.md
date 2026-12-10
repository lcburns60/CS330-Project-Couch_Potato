# Frontend tests

The `frontend/tests/` directory contains automated tests for the frontend's API clients, filtering algorithms, discovery state, React components, authentication pages, context providers, and hooks. The suite uses Vitest and React Testing Library to verify observable behavior without requiring a running backend, database, or live TMDB or pricing service.

The tests generally execute the actual module under test and replace its external dependencies. Pure utility tests inject request functions or simulate browser storage; React tests render real components or hooks with mocked API clients and, where needed, a real in-memory router. HTTP contract tests replace `fetch` rather than contacting a server.

## Directory structure

| File | Responsibility |
| --- | --- |
| `apiContracts.test.js` | HTTP serialization, API wrapper endpoints, pricing requests, TMDB requests, and review requests. |
| `authContext.test.jsx` | Authentication provider state and account operations. |
| `authForms.behavior.test.jsx` | Login and registration form interactions, validation, errors, and navigation. |
| `components.test.jsx` | Star rating interaction and accessible form field labels. |
| `discoveryBoundaries.test.mjs` | Filtering validation branches, loop boundaries, pagination, and concurrent detail requests. |
| `discoveryHooks.test.jsx` | Discovery state restoration, category changes, and default landing sections. |
| `discoveryResults.behavior.test.jsx` | Search results, pagination, cache restoration, cancellation, and streaming-provider directory. |
| `discoverySession.test.mjs` | Session-storage resilience and result cache validation. |
| `discoveryState.test.mjs` | Filter normalization, category presets, validation, metadata merging, and deduplication. |
| `filterMenu.behavior.test.jsx` | Draft filter interactions, independent metadata requests, and keyword pagination. |
| `libraryFilter.test.mjs` | Local filtering and sorting of saved media. |
| `mediaFilter.test.mjs` | Core discovery and search algorithms, metadata retrieval, and availability matching. |
| `mediaListsContext.test.jsx` | Saved-list membership, validation, concurrent writes, and account isolation. |
| `recentlyViewed.test.jsx` | History hydration, batching, partial failures, and cancellation. |
| `routeGuardPaths.test.jsx` | Authentication loading states, redirects, and original-location preservation. |
| `RouteGuards.test.jsx` | Basic protected-route access and guest redirection. |
| `titlePrices.behavior.test.jsx` | Pricing request lifecycle, provider grouping, offer formatting, and safe links. |
| `tmdbClient.test.js` | Basic TMDB proxy URL, query parameters, and error handling. |
| `useMediaLists.test.jsx` | Title-specific saved-list controls and feedback. |
| [`helpers/`](helpers/README.md) | Shared controllable-promise utilities for asynchronous tests. |

## Running the tests

Run commands from the `frontend/` directory after installing the frontend dependencies using its package manifest and lockfile. With a configured npm test script, use `npm test`. The following commands invoke the local Vitest installation directly:

```sh
# Install the locked dependencies (requires package-lock.json).
npm ci

# Run the complete suite once.
npx vitest run

# Run a single test file.
npx vitest run tests/filterMenu.behavior.test.jsx

# Run tests whose names match a pattern.
npx vitest run tests/titlePrices.behavior.test.jsx -t "changing ID"

# Watch mode during development.
npx vitest
```

For coverage reporting, run `npx vitest run --coverage` if a compatible coverage provider is installed and configured. Coverage settings, thresholds, npm scripts, dependency versions, and CI commands belong to the root frontend configuration; they are not defined by these test files. Consult the project configuration before changing them.

### Test environments and dependencies

- **Vitest** supplies the test runner, assertions, lifecycle hooks, module mocks, and parameterized tests.
- **React Testing Library** supplies `render`, `renderHook`, `screen`, `within`, `fireEvent`, `act`, `waitFor`, and `cleanup` as needed.
- **jsdom** provides the simulated DOM and browser APIs for JSX tests, selected with `// @vitest-environment jsdom` at the top of those files.
- **React Router** supplies `MemoryRouter`, `Routes`, `Route`, and route-inspection hooks for navigation tests. No real browser navigation is necessary.
- **Node strict assertions** (`node:assert/strict`) are used by several `.mjs` tests alongside Vitest's `test` function.
- **Fetch platform APIs**, including `Response` and `AbortController`, are used by the network-contract and cancellation tests.

The `.js` and `.mjs` tests do not request a DOM environment explicitly. The storage tests provide their own in-memory `sessionStorage` substitute. The API tests set dummy `VITE_API_BASE` values before importing modules that read the environment at initialization. No production secrets should be added to these fixtures.

## Test coverage by module

### API contracts and transport

#### `apiContracts.test.js`

**Modules under test:** `src/api/client.js`, `src/api/titlePrices.js`, `src/api/tmdbClient.js`, and `src/utils/reviews.js`.

This suite verifies the frontend's HTTP contract independently of the Express server. It uses a mocked global `fetch`, synthetic `Response` instances, and fresh module imports after stubbing `VITE_API_BASE`.

- `apiRequest`: cookie credentials, object serialization, pre-serialized strings, falsy bodies, custom headers, cancellation signals, JSON/text response selection, error messages, propagated network and parsing failures, and rejection of an empty API base URL.
- API wrappers: a parameterized table checks all 18 listed methods for endpoint, HTTP method, serialized body, signal forwarding, response value, and cookie credentials.
- Pricing client: invalid and valid identifier boundaries, `movie`/`show` media types, numeric strings, safe integers, and unsuccessful HTTP responses. Invalid inputs must be rejected before `fetch` runs.
- TMDB client: query serialization for zero, one, two, and eight parameters; omission of null, undefined, and empty values while preserving zero and false; HTTP error fallbacks and cancellation propagation.
- Reviews: public lookup, save/list/delete request contracts, authentication-specific errors for submission and personal review retrieval, backend-provided messages, and unreadable error responses.

| API group | Methods checked |
| --- | --- |
| `authApi` | `session`, `login`, `logout`, `register` |
| `userMediaApi` | `getRecent`, `recordView`, `getList`, `getMembership`, `addToList`, `removeFromList` |
| `accountApi` | `getProfile`, `updateBio`, `updateAvatar`, `removeAvatar`, `changeUsername`, `changePassword`, `clearData`, `deleteAccount` |

The test uses a trailing slash in the dummy base URL for the shared, pricing, and TMDB clients, but removes it before importing the review utility because that utility does not strip the slash itself. Global and environment stubs are restored after each test.

#### `tmdbClient.test.js`

**Module under test:** `src/api/tmdbClient.js`.

The smaller TMDB suite checks that the configured backend URL is used for `/api/tmdb/` requests, query parameters are encoded, cookies accompany requests, and server errors are reported. It resets the module cache and substitutes `fetch` and the API base URL before importing the client. The additional API-contract suite exercises more response and query branches.

These tests validate what the client sends and how it responds to simulated responses. They do not verify actual server routes, CORS policy, cookie delivery across origins, external service availability, or database behavior.

### Authentication and routing

#### `authContext.test.jsx`

**Module under test:** `src/context/AuthContext.jsx` (`AuthProvider`, `useAuth`).

The real provider wraps a rendered hook; authentication and account API methods are mocked. `initialized()` waits for the initial session lookup to complete. `deferred()` controls pending session responses.

Coverage includes initial loading, authenticated and guest state, missing session users, rejected session requests, login followed by session refresh, failed login or session refresh, username changes, successful versus failed account deletion, local logout even when the server rejects logout, and the error raised when `useAuth` is invoked outside its provider. Assertions inspect public hook state instead of internal React state setters.

#### `authForms.behavior.test.jsx`

**Modules under test:** `src/pages/login.jsx` and `src/pages/signup.jsx`.

Real forms are rendered inside a `MemoryRouter`. The test mocks the login hook and registration request but retains the real `ApiError` class because the pages use `instanceof` to distinguish API errors from other failures. A dummy API base URL is stubbed before the original API module is loaded.

- Login: redirect to the saved destination or `/home`, required fields, pending submission state, duplicate-click prevention, backend/network error messages, retry with edited fields, passkey placeholder behavior, and navigation to signup.
- Signup: submission of email, username, and password; history replacement on success; error and retry handling; missing or invalid required fields; password input attributes; acceptance of an eight-character password; pending-request behavior; and navigation back to login.
- Navigation buttons: moving between login and signup must not submit a filled form.

Local helpers include `mount`, `mountSignup`, `fill`, `button`, and `submit`. `Destination` exposes the actual pathname and navigation type so tests can verify navigation without depending on the destination page's layout. Controlled promises make the pending and failure cases deterministic.

The browser-like checks establish the behavior exercised in jsdom; they are not a substitute for backend credential validation or full browser tests of native form constraints.

#### `RouteGuards.test.jsx` and `routeGuardPaths.test.jsx`

**Module under test:** `src/components/RouteGuards.jsx`.

Both suites use a real `MemoryRouter` and a mocked `useAuth()` result. The first checks that authenticated users reach protected content and guests reach login. The second adds loading-state behavior on private and login routes, preservation of the original location in redirect state, guest access to login, and redirecting authenticated users away from login to `/home`.

The routes and probe elements are defined in the tests; the production route tree in `src/main.jsx` is not mounted. These tests therefore do not establish that every production route is protected or that account-specific route ownership is enforced.

### Discovery, search, and filtering

#### `discoveryState.test.mjs`

**Module under test:** `src/utils/discoveryState.mjs`.

Verifies `quickFilters`, `activeQuickCategory`, `hasFilters`, `normalizeFilters`, `filtersForRequest`, `validateDraft`, `mergeOptions`, and `appendUnique`. Covers all five quick presets, changes to media selection, custom filters, order-independent defaults, trimmed search text, preservation of explicit zero, invalid ranges and people-only searches, keyword-ID conversion, removal of the legacy region field, provider merging, and pagination deduplication by media type and ID. Date-sensitive preset assertions use a fixed date rather than relying on the current clock.

#### `discoverySession.test.mjs`

**Module under test:** `src/utils/discoverySession.mjs`.

Tests `sessionKey`, `readSession`, `writeSession`, `removeSession`, and `readResults` with a `Map`-backed storage double. Cases include route/record-type separation, round-trip storage, removal, malformed JSON, blocked storage, quota failures, circular values, and invalid cache records.

Each cache validation case changes a single relevant field of an otherwise valid record. Timestamp checks use a fixed `now`. Cache ages of zero, one millisecond, TTL minus one, exactly TTL, and TTL plus one establish that a result exactly 15 minutes old is expired. The global storage stub is restored after each test.

#### `mediaFilter.test.mjs`

**Module under test:** `src/utils/mediaFilterCore.mjs` (`createMediaFilter`, `categoryFilters`).

A fake request handler supplies TMDB-shaped results and records requested paths and parameters. This isolates the filtering algorithms from HTTP transport. Coverage includes:

- Default movie/TV discovery and category-specific request parameters.
- Text search, local genre/rating checks, explicit person opt-in, and title-only filters.
- US availability matching, provider and offer matching, movie certification delegated to discovery, and TV certification checked in details.
- TV episode runtimes satisfying both bounds using the same reported duration, including missing metadata.
- Skipping exhausted endpoints, handling empty filtered pages, and retaining overlapping movie/TV IDs.
- Invalid ranges rejected before requests, API errors distinct from empty results, cancellation propagation, and a maximum of four simultaneous detail requests.
- Independent movie/TV menu options, English language names, US certifications, and keyword search parameters.

#### `discoveryBoundaries.test.mjs`

**Modules under test:** `src/utils/discoveryState.mjs` and `src/utils/mediaFilterCore.mjs`.

Supplements the main filtering tests with individual validation branches and loop boundaries. Invalid inputs include reversed dates, ratings outside 0–10, nonpositive or fractional runtime, invalid certification, invalid keyword IDs, and negative/fractional vote counts. People-only validation checks each title-specific filter independently. Valid cases include ratings of zero and ten, runtime of one minute, zero votes, equal dates, and equal range endpoints.

The suite exercises normalization and deduplication, merged option lists, empty/exhausted endpoints, relevance merging, category errors, absent metadata, and local saved-title fallback names. Pagination is tested at pages 1, 2, 250, 499, and 500 against a reported total above 500. The worker pool is tested with 0, 1, 2, 3, 4, 5, and 12 candidates. It checks that the fifth and later items are handled rather than dropped and that peak concurrent work is `Math.min(4, candidateCount)`. Failure and cancellation tests verify that new detail requests stop being scheduled under the exercised conditions.

#### `libraryFilter.test.mjs`

**Module under test:** `filterSavedMedia` from `src/utils/mediaFilterCore.mjs`.

Uses hydrated movie and TV fixtures with the same numeric ID. Verifies preservation of default ordering, local title search, inclusive rating/runtime bounds, OR within genre and keyword groups and AND between groups, provider and offer matching in the same US availability entry, exact certification matching, explicit sorting across the full supplied list, and rejection of items missing required metadata. This is a pure filtering test, not a test of the library page's data retrieval or rendering.

#### `discoveryHooks.test.jsx`

**Modules under test:** `src/utils/useDiscovery.js`, `src/utils/useLandingSections.js`, and the session-storage helpers they consume.

Uses `renderHook`, a `/search` memory router, real session storage in jsdom, and a mocked `tmdbRequest`. The discovery tests check default state, restored settings, invalid cached settings, category toggling, query preservation, streaming-directory transitions, and clearing only the current route's cached results. Landing-section tests use 0, 1, 2, and 6 definitions, missing paths/results, isolated API failures, and delayed resolution or rejection of obsolete requests after definitions change. The latter cases use controllable promises instead of timers.

#### `discoveryResults.behavior.test.jsx`

**Module under test:** `src/components/DiscoveryResults.jsx`.

Mocks `filterMedia` and `getFilterOptions`, and replaces `MediaCards` with a small accessible list that reveals the titles passed to it. The real discovery-results component, its pagination and cache logic, and the memory router remain active. `mount()` returns a `change()` helper for replacing discovery props; `title()` and `page()` construct result fixtures. The suite clears session storage before and after each test.

- Default content without requests, headings based on query/category, initial loading and result rendering, cached snapshots, and zero/one/two/eight-title cases.
- Empty nonterminal pages, next-page request parameters, deduplication, and disabling duplicate pagination while pending.
- First-page error recovery and retry of a failed later page without discarding earlier results.
- Cache restoration, resumed pagination, expired/mismatched/malformed cache rejection, cancellation when search changes, and cancellation on unmount.
- Streaming-directory precedence, US default, provider merging and ordering, absent logos, failure/retry, and obsolete responses after a region change.

The media-card stub intentionally avoids testing images, saved-list controls, or the card's navigation behavior here.

#### `filterMenu.behavior.test.jsx`

**Module under test:** `src/components/FilterMenu.jsx`.

Only the API boundary (`getFilterOptions`, `getMenuMetadata`, and `searchKeywords`) is mocked. Real filter helpers, draft validation, and internal checkbox/keyword components are exercised together. The fixtures include overlapping movie/TV genres and providers, languages, ordered certifications, and an invalid certification entry.

- Draft defaults, media-specific choices, library-mode restrictions, local edits before Apply, availability selections, certification/media-type synchronization, and preserving existing choices missing from newly fetched metadata.
- Cancel, Reset, invalid draft messages, correction after a validation error, and valid text-only people search.
- Independent metadata loading/error states, independent retries, server error messages, cancellation on unmount, and option counts of 0, 1, 2, and 6.
- Keyword lookup via button or Enter, skipping blank queries, selection/removal, deduplication across pages, keeping prior results on pagination failure, retrying the same page, obsolete-query cancellation, reset during an active request, missing response fields, and the 500-page cap.

Local helpers (`mount`, `ready`, `group`, `change`, `click`, `apply`, `lookup`) express interactions through visible labels and roles. Controlled promises make pending requests and out-of-order completions reproducible.

### Saved lists and viewing history

#### `mediaListsContext.test.jsx`

**Module under test:** `src/context/MediaListsContext.jsx` (`MediaListsProvider`, `useSavedLists`, `mediaKey`).

Uses the real provider with mocked authentication and saved-list APIs. The suite verifies guest behavior, independent favorite/watchlist membership, empty and populated lists, load failure and retry, invalid list/type/ID rejection without I/O, and unsigned 32-bit ID boundaries through `4294967295`. It checks that removing a movie does not remove a TV show with the same ID or affect another list, that a server `saved: false` response leaves membership absent, and that per-entry pending locks prevent duplicate writes while allowing independent list operations. Failed writes release their locks, and account switching aborts obsolete requests and prevents stale updates. An out-of-provider hook call must throw.

#### `useMediaLists.test.jsx`

**Module under test:** `src/utils/useMediaLists.js`.

Uses a mocked saved-list store while keeping the real `mediaKey` helper. The hook's membership flags, disabled states, feedback messages, and errors are verified without rerunning the provider's tests. Guest, unsupported type, unready store, and pending operations must not trigger an invalid toggle. Parameterized cases exercise favorite/watchlist additions and removals, a null result, specific/fallback errors, feedback scoped to account and title, and precedence of the global list error.

#### `recentlyViewed.test.jsx`

**Module under test:** `src/utils/useRecentlyViewed.js`.

Mocks the current user, history API, and TMDB detail client. Verifies that guests make no history request; authenticated history is hydrated in original order in batches of ten; individual failed details are skipped; and a failure of the initial history request is exposed. The tested history lengths are 0, 1, 2, 5, 9, 10, 11, 20, 49, 50, and 51. The 51-entry case checks that the hook can process a response exceeding the expected backend history limit; it does not establish the server's actual limit.

The second batch must wait for the first batch to settle. Account switching cancels current requests and stops subsequent batches; late success or failure after logout must not update the new state. A separate test explicitly preserves the current behavior that an all-failed detail batch produces an empty history without a history-level error.

### Shared UI and pricing

#### `components.test.jsx`

**Modules under test:** `src/components/RatingStars.jsx` and `src/components/FormField.jsx`.

Checks that a user can select and deselect a rating, including rerendering the controlled rating prop, and that a form field's label is associated with its input. These are focused interaction and accessibility-contract tests rather than exhaustive component coverage.

#### `titlePrices.behavior.test.jsx`

**Module under test:** `src/components/TitlePrices.jsx`.

Mocks `getTitlePrices` but keeps the actual pricing display and grouping helpers. `offer`, `sub`, and `provider` create overridable rental, subscription, and provider fixtures. `mount` renders the selected media identity; `card`, `category`, and `rowTexts` inspect semantic article/heading/list structures rather than CSS classes.

- Request lifecycle: initial loading, error versus empty results, media ID/type changes, late success/failure, abort signals, and unmount cancellation.
- Price validation: unknown/null/nonfinite/negative values are excluded, while zero, numeric strings, and small positive values can display. Tests cover empty and populated offer/provider collections.
- Grouping: Subscription Gauge service aliases, repeated TMDB providers, deduplicated offers, recovered logos, and skipping providers without priced offers.
- Plan presentation: monthly/annual plan grouping, annual-only monthly-equivalent sorting, separate currencies and service identities, bundle labels, subscription/rental/purchase/bundle sections, fallback labels, rental sorting, and TV scope warnings when unspecified.
- Formatting and links: currency formatting and fallback, HTTPS-only offer links, new-tab opener protection, failed-image initials, and question-mark fallback for missing provider names.

The suite uses synthetic price records; it does not validate real provider prices, provider mappings in the database, or external link availability.

## Shared testing conventions

### Isolation and cleanup

Use `vi.mock()` for dependencies at the boundary of the unit under test. Keep the actual functions responsible for the behavior being verified. `vi.fn()` allows tests to supply results, reject requests, and assert arguments and call counts. Use `vi.resetAllMocks()` when previous mock implementations must be discarded, `vi.clearAllMocks()` when only recorded calls need clearing, and restore global/environment stubs when finished. Rendered React trees should be unmounted with `cleanup()` or the render result's `unmount()` method; clear session storage for suites that write to it.

When testing a module that reads `import.meta.env` during import, stub the environment before loading it. Reset the module cache and use a dynamic import if a different configuration must be evaluated. A fake endpoint must remain accompanied by a mock transport or mocked API methods; the endpoint alone is not network isolation.

### Asynchronous behavior

Use [`helpers/`](helpers/README.md) for requests whose settlement order matters. A test can leave a request pending, observe loading or disabled controls, change account/media/filter state, and then settle the obsolete request to verify that it cannot update the current UI. Assert both the abort signal and the absence of stale effects where relevant. The promise doubles do not automatically reject on abort, which is useful for modeling late responses even after cancellation.

Use `act` around direct asynchronous React state changes, `findBy*` queries for UI that appears later, and `waitFor` for asynchronous assertions. Avoid arbitrary sleep timers. `test.each` is useful for related boundary values and failure variants, while ordinary loops can generate independently named cases.

### Adding new tests

1. Identify the public behavior or contract being changed and choose an existing suite if its scope matches.
2. Keep fixtures small and representative; add empty, valid boundary, invalid, failure, and cancellation cases as appropriate.
3. Mock external dependencies rather than the algorithm or component being evaluated. For filtering, inject a fake request function into `createMediaFilter`.
4. Assert returned data, request arguments, public hook state, accessible UI, or navigation. Avoid asserting internal state setter calls and incidental markup.
5. Restore mocks, stubs, storage, and rendered components as appropriate. Run the focused test and then the full suite before pushing changes.

## Maintenance notes and suggested extensions

| Area | Suggested improvement |
| --- | --- |
| Route guards and TMDB client | The small original suites overlap with the expanded route-path and API-contract suites. Consider consolidating only after preserving any distinct assertions; use consistent filename casing. |
| Shared helpers | `deferred()` and `controlledRequest()` currently implement the same promise primitive. They could share an implementation while retaining React-specific settlement helpers. |
| Authentication | Failed logout currently clears local state, and failed initial session lookup is treated as guest state. Tests explicitly preserve those behaviors. If the security or UX policy changes, update implementation and tests together. |
| Recently viewed | All failed details intentionally produce an empty history with no error in the current test. If a future UX distinguishes complete detail failure from an empty history, revise that regression expectation. |
| Review transport | Review tests avoid a trailing slash in the API base because the current helper does not normalize it. A future shared-client migration should add a regression case for both base URL forms. |
| Page-level coverage | Add direct tests for account/profile actions, avatar preparation, review submission, title changes, and saved-library rendering as these features evolve. API and hook tests alone do not cover page wiring. |
| Production routing | Add an integration test mounting the actual route tree, including account-owned routes, rather than only the route guards with artificial routes. |
| End-to-end behavior | A separate browser/server integration suite could verify real authentication cookies, backend authorization, and cross-origin deployment behavior. Keep those tests isolated from production data and services. |

## Scope of this documentation

This README describes the assertions and test design in the 19 supplied test files. The two helper modules have their own README.
