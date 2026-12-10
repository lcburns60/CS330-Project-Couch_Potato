# Frontend Pages

## Overview

The `frontend/src/pages/` directory contains the route-level React views for Couch Potato, the shared navigation header, and the media-card renderer. These modules assemble reusable components, coordinate page-specific state, retrieve data through the frontend API and utility modules, and present the application's browsing, authentication, review, library, and account-management features.

Routing is configured outside this directory in `../main.jsx`. Pages should not independently implement authentication, saved-list synchronization, or the shared filtering algorithms. See the documentation in [`../components/`](../components/README.md), [`../context/`](../context/README.md), [`../api/`](../api/README.md), and [`../utils/`](../utils/README.md) for those interfaces.

## Directory structure

```text
src/pages/
├── account-settings.css  # Account settings and shared profile controls
├── account.jsx           # Account and personal data management
├── header.css            # Shared navigation header styling
├── header.jsx            # Navigation and account controls
├── home.css              # Home category and media-card styling
├── home.jsx              # Home and default discovery sections
├── library.css           # Saved-list layout and tabs
├── library.jsx           # Favorites and watchlist browsing
├── login.css             # Shared authentication form styling
├── login.jsx             # Existing-user authentication
├── main.jsx              # Public landing page
├── main.module.css      # Scoped landing page styling
├── mediacards.jsx        # Shared media-card renderer
├── mediaCardsLists.css   # Favorite button and error styling
├── movietv.css           # Title details and review layout
├── movietv.jsx           # Movie and TV details
├── profile.css           # Personal profile and review history styling
├── profile.jsx           # Personal profile and review management
├── review.css            # Review submission form styling
├── review.jsx            # Persistent review submission
├── search.css            # Search and media-card styling
├── search.jsx            # Search, discovery, and viewing history
├── signup.jsx            # Account registration
└── README.md
```

## Navigation and page interfaces

The following paths are used or expected by the supplied page modules. The actual route registration, authentication guards, and account-ownership checks are defined in `src/main.jsx`, not in this directory.

| Path | Default export | Purpose |
| --- | --- | --- |
| `/` | `MainPage` | Public introduction and authentication links. |
| `/login` | `LoginPage` | Sign in to an existing account. |
| `/signup` | `SignUpPage` | Register an account. |
| `/home` | `HomePage` | Browse default sections and discovery results. |
| `/search` | `SearchPage` | Search titles and view recent history. |
| `/profile/:username` | `ProfilePage` | Current user's bio, image, and reviews. |
| `/profile/:username/library` | `LibraryPage` | Current user's favorites or watchlist. |
| `/account` | `AccountPage` | Change account credentials or delete data. |
| `/movies/:slug`, `/shows/:slug` | `MovieTv` | Display a movie or TV title. |
| `/movies/:slug/reviews/new`, `/shows/:slug/reviews/new` | `ReviewPage` | Submit a review for a title. |
| Shared layout | `PageHeader` | Navigation, avatar, and sign-out controls. |
| Shared renderer | `MediaCards` | Display grouped title and person cards. |

All JSX files export one default component. Except for `LoginPage` and `MediaCards`, the components take no explicit props; they obtain their data from hooks, router state, or APIs. `LoginPage` declares an unused `setAuthenticated` prop. Each component returns JSX. Private helper functions and hooks described below are not exported.

## `main.jsx`

### `MainPage()`

Renders the public Couch Potato landing page, consisting of the application name, `CouchPotatoLogo`, the tagline, and Login and Sign Up buttons. Calls `navigate('/login')` or `navigate('/signup')` when the appropriate button is selected.

**Dependencies:** `useNavigate`, `CouchPotatoLogo`, and `main.module.css`. No network requests or page-local state are required. The CSS module keeps the landing page classes separate from the ordinary global CSS selectors used elsewhere.

## `login.jsx`

### `LoginPage({setAuthenticated})`

Renders controlled username and password inputs through `FormField`. The legacy `setAuthenticated` prop is unused; authentication is handled by `useAuth().login()`.

| State | Initial value | Purpose |
| --- | --- | --- |
| `username`, `password` | `''` | Entered credentials. |
| `error` | `''` | Authentication or network error. |
| `submitting` | `false` | Disables the submit button and changes its label while a request is pending. |

### Internal function: `handleLogin(event)`

- **Parameter:** React form submission event.
- **Returns:** `Promise<void>`; failures are handled through page state.
- Prevents native submission, clears the previous error, and calls `login({username, password})`.
- On success, replaces the current history entry with `location.state?.from?.pathname`, or `/home` if no prior destination was supplied. The search string and hash of the original destination are not restored.
- Displays the `ApiError` message or a generic server-connection error on failure; always clears `submitting` afterward.

The passkey button only displays a placeholder alert. The registration button navigates to `/signup`. Both fields are required, with username and current-password autocomplete hints.

**Dependencies:** `AuthContext`, `ApiError`, `FormField`, React Router, and `login.css`. The file also contains unused imports of `axios` and the named `React` binding.

## `signup.jsx`

### `SignUpPage()`

Renders email, username, and password fields. The initial form is `{email: '', username: '', password: ''}`. All fields are required; the browser checks email syntax and enforces a minimum password length of eight characters. Backend validation remains authoritative.

| Internal function | Parameters / return | Behavior |
| --- | --- | --- |
| `update(key)` | Form field name → change-event handler | Copies the form object and updates the selected field. |
| `submit(event)` | Form event → `Promise<void>` | Prevents duplicate submissions while `submitting` is true, calls `authApi.register(form)`, and redirects to `/login` with history replacement on success. |

Errors from `ApiError` are displayed directly; other failures display `Unable to register.`. The submit button is disabled until the request finishes. Registration does not call the login operation. Existing users may navigate directly to `/login`.

**Dependencies:** `authApi`, `ApiError`, `FormField`, `useNavigate`, and shared `login.css`.

## `header.jsx`

### `PageHeader()`

Renders the shared logo, Home, Profile, Library, Search, account settings, and sign-out controls. The profile path is built using `encodeURIComponent(user.username)`; without a user, the profile and library links target `/login`. The logo links to `/home`, the avatar links to `/account`, and Sign out calls the authentication context's `logout()` method.

### Avatar synchronization

- `DEFAULT_AVATAR` is `/img/bobbyhill.jpg`, served from `frontend/public/`.
- The avatar effect depends on `user?.id`. It resets the displayed image to the default and skips retrieval if there is no authenticated user ID.
- Internal `loadAvatar()` aborts a previous in-flight avatar request, creates a new `AbortController`, and awaits `accountApi.getProfile(signal)`. It uses `profile.avatarDataUrl` when present, otherwise the default image. Failed non-aborted requests also use the default.
- The effect listens for the browser event `avatar-updated`, dispatched by the profile page after uploading or removing an image. Cleanup aborts the active request and unregisters the event listener.
- An image-load failure switches the source to the default if it is not already the default.

**Dependencies:** `useAuth`, `accountApi`, `Link`, `Icon`, `CouchPotatoLogo`, and `header.css`.

## `home.jsx`

### `HomePage()`

Combines `useDiscovery()`, `DiscoveryPanel`, `DiscoveryResults`, and `useLandingSections(LANDING)`. The default content consists of `MediaCards` sections and any landing-section errors. `DiscoveryResults` selects between this default content and active discovery results. The Home panel does not enable its optional text search input.

| Section title | TMDB proxy path | Explicit media type |
| --- | --- | --- |
| Recommended | `movie/top_rated` | `movie` |
| Trending | `trending/all/week` | None; result type is supplied by TMDB. |
| New Releases | `movie/now_playing` | `movie` |

Recommended is a top-rated movie feed rather than a personalized recommendation algorithm. New Releases represents the now-playing endpoint. Request handling and discovery logic are delegated to the shared utilities and components.

**Styles:** `home.css`.

## `search.jsx`

### `SearchPage()`

Uses the same discovery architecture as Home, but passes `showSearch` to `DiscoveryPanel`. Its default content includes weekly trending titles under **Top Searches** and, for authenticated users, **Recently Viewed**. Top Searches does not represent actual application search statistics.

`useRecentlyViewed()` supplies `items`, `error`, and `authenticated`. The recent-history section hides placeholder cards, displays up to ten titles initially (`RECENT_DISPLAY_COUNT`), and adds ten to the display limit on each Load More click (`RECENT_LOAD_MORE_COUNT`). This button increases the number of already supplied items shown by `MediaCards`; it does not itself issue a request. Errors from history and the landing section appear as alerts in the default content.

Recently viewed entries are recorded by the title details page rather than by submitting search terms.

**Dependencies:** `useDiscovery`, `useLandingSections`, `useRecentlyViewed`, `DiscoveryPanel`, `DiscoveryResults`, `MediaCards`, and `search.css`.

## `library.jsx`

### `LibraryPage()`

Renders the authenticated user's saved lists. `useSavedLists()` supplies `lists`, `ready`, `error`, and `retry`. The URL query parameter `list=watchlist` selects the watchlist; other values or no parameter select favorites. Tab labels display the total number of saved entries before filtering.

`DiscoveryPanel` is rendered with both `showSearch` and `library` enabled. Unlike the Home and Search discovery views, this page hydrates the selected list's metadata and calls `filterSavedMedia()` locally. It does not use `DiscoveryResults` to search the entire TMDB catalog.

| Constant | Value | Purpose |
| --- | --- | --- |
| `PAGE_SIZE` | 10 | Initial and additional visible result counts. |
| `DETAIL_CONCURRENCY` | 4 | Maximum parallel metadata workers per hydration run. |
| `CACHE_TTL` | 300,000 ms | Five-minute metadata reuse window. |

The memoized filtering calculation depends on hydrated items and the serialized discovery request. Filtering exceptions become an empty result and error message. The display count is keyed by selected list and serialized request; a different key uses the initial page size until Load More updates it. Results do not use placeholder cards.

### Internal hook: `useLibraryDetails(entries, enabled)`

| Parameter | Type | Description |
| --- | --- | --- |
| `entries` | `Array<{mediaType, mediaId}>` | Saved entries for the currently selected list. |
| `enabled` | `boolean` | Whether list membership is ready and hydration may proceed. |

**Returns:** `{items, failures, loading, retry}`. `items` contains hydrated TMDB records with `media_type` attached, `failures` counts unsuccessful detail requests, `loading` indicates pending hydration, and `retry()` increments a retry counter.

1. Starts a cancellable request run when the entries, enabled flag, or retry counter changes.
2. Uses `mediaKey(mediaType, mediaId)` for its in-memory cache. A fresh cache entry is reused instead of making another API request.
3. Up to four workers consume a shared index queue. The results array preserves the input entry order, excluding unsuccessful records.
4. Movie requests append `keywords,release_dates,watch/providers`; TV requests append `keywords,content_ratings,watch/providers`.
5. On completion, publishes the successful details and failure count. Cleanup aborts obsolete requests, and state belonging to a different entries reference or retry counter is not returned as current data.

The cache lives for the mounted hook instance. Expiration is checked when hydration runs; there is no timer that automatically refreshes the list.

### Internal function: `selectList(type)`

Accepts `favorite` or `watchlist`. Updates the URL while preserving unrelated query parameters, removing `list` for favorites and setting it for the other tab. Returns `void`.

The UI distinguishes membership loading errors (retry through context), detail loading failures (retry through the local hook), filtering errors, empty lists, and no matching results. Partial detail failures may coexist with successfully loaded cards.

**Dependencies:** `MediaListsContext`, `mediaKey`, `useDiscovery`, `tmdbRequest`, `filterSavedMedia`, `DiscoveryPanel`, `MediaCards`, `search.css`, and `library.css`.

## `mediacards.jsx`

### `MediaCards({sections, sectionTitle, items, showAll})`

Shared renderer for movie, TV, and person results. Although located in `pages/`, it is a reusable component rather than a route-level view.

| Prop | Type / default | Description |
| --- | --- | --- |
| `sections` | `object[]`, `[]` | Groups to render. If nonempty, takes precedence over the single-section configuration. |
| `sectionTitle` | `string`, optional | Heading for the fallback single section. |
| `items` | `object[]`, `[]` | Fallback list of media records. |
| `showAll` | `boolean`, `false` | Uses the entire list by default and disables default placeholders. |

Each section accepts the following fields:

| Field | Type | Description |
| --- | --- | --- |
| `title` | `string` | Section heading and React key; should be unique among sections. |
| `items` | `object[]`, optional | Media records; falls back to the component's `items`. |
| `displayCount` | `number`, optional | Maximum number of records displayed. Defaults to five or the full list in `showAll` mode. |
| `showPlaceholders` | `boolean`, optional | Whether to fill incomplete rows with empty cards. Defaults to `!showAll`. |
| `onLoadMore` | `() => void`, optional | Parent-supplied callback, displayed only when more records exist in the supplied list. |

Records use TMDB fields including `id`, `media_type`, `title`, `name`, `backdrop_path`, `poster_path`, and `profile_path`. Each row contains up to five actual items. When `showAll` is false, at least one row is rendered even for an empty list; placeholders depend on the section setting. Pagination is controlled by the parent, not by this renderer.

```jsx
<MediaCards sections={[{
    title: 'Favorites',
    items: savedTitles,
    displayCount: 10,
    showPlaceholders: false,
    onLoadMore: increaseDisplayCount
}]} />
```

### Internal components

`MediaCard({item})` renders a single record. It prefers backdrop images, then poster images, then profile images, using `https://image.tmdb.org/t/p/w780` and lazy loading. TV classification uses `media_type === 'tv'`, or a name-only record without an explicit media type. Person cards are non-navigable and have no favorite button. Other records link to `/movies/:id` or `/shows/:id` and pass `{discoveryReturn: pathname + search + hash}` through router state.

`FavoriteButton({mediaType, mediaId, name})` uses `useAuth()` and `useMediaLists()` to read membership, disabled state, errors, and operation feedback. Clicking it calls `toggle('favorite')`. It exposes an accessible name and pressed state and renders a visible error when the hook reports a failed operation. The button uses an inline SVG bookmark; its fill and interaction states are controlled by `mediaCardsLists.css`.

**Dependencies:** `Link`, `useLocation`, `LoadMoreButton`, `AuthContext`, `useMediaLists`, and `mediaCardsLists.css`. Card layout also depends on shared global and page styles.

## `movietv.jsx`

### `MovieTv()`

Displays the selected title, poster, synopsis, maturity rating, TMDB score, genres, year, cast, saved-list actions, reviews, and watch options. Movie and TV pages share this implementation.

### Route inputs

| Input | Behavior |
| --- | --- |
| `location.pathname` | A path starting with `/shows` selects `tv`; otherwise selects `movie`. |
| `slug` | Preferred TMDB identifier from route parameters. |
| `id` query parameter | Fallback identifier when `slug` is absent. |
| Default ID | `550` when neither identifier is present. |
| `location.state.discoveryReturn` | A string indicates arrival from a result card. The Back to results button calls `navigate(-1)`; it does not navigate directly to the stored string. Otherwise the button navigates to `/search`. |

### Data retrieval and display

The title effect depends on `type`, `id`, and `userId`. It calls `tmdbRequest()` with the selected path and requests additional metadata in one response:

| Media type | Path | `append_to_response` |
| --- | --- | --- |
| Movie | `movie/${id}` | `credits,release_dates,watch/providers` |
| TV | `tv/${id}` | `credits,content_ratings,watch/providers` |

After successful retrieval, the page stores the media object and, if authenticated, calls `userMediaApi.recordView(type, id)`. Recording failures are logged to the console without preventing title display. The effect uses a cancellation flag to ignore stale results, not an abort signal to cancel network activity.

Display values are derived from the returned metadata:

- Title: `title`, then `name`, then a placeholder.
- Year: first four characters of the release or first-air date.
- Genres: comma-separated genre names.
- Cast: first ten cast names.
- TMDB score: one decimal place out of ten; a falsy score is displayed as `N/A`.
- Maturity rating: US content rating for TV or first nonempty US release certification for movies; defaults to `N/A`.
- Poster: TMDB `w500` image or a placeholder.

### Saved-list and pricing interfaces

`useMediaLists(userId, type, id)` supplies membership, disabled state, feedback, and a toggle function. The bookmark calls `toggleMediaList('favorite')`; the clock calls `toggleMediaList('watchlist')`. Buttons are disabled when saved-list operations are unavailable, title retrieval is pending, or retrieval has failed.

`TitlePrices` receives `tmdbId={id}` and `mediaType={type === 'tv' ? 'show' : 'movie'}`. Preserve this conversion: the pricing component uses `show`, while TMDB, reviews, and saved-list operations use `tv`.

### Reviews

An independent effect calls `loadReviews(type, id)` whenever the title changes and uses a cleanup flag to suppress stale responses. The first review uses the `featured` `ReviewCard` variant; the remaining reviews use `compact`. Three reviews are shown initially, with a button to show all or collapse them.

The `+ Post` link opens the dedicated review page at `/${type === 'tv' ? 'shows' : 'movies'}/${id}/reviews/new`. Its query string includes `title`, `mediaType`, `mediaId`, and the poster URL when available.

An older inline form and private `submitReview(event)` handler remain in this module. The handler checks nonblank title and body, constructs a local review (including a timestamp-based ID and `You` as its author), prepends it to `reviews`, and clears the form. **It does not save to the backend.** `showReviewForm` starts false and no current control sets it true, so the visible posting workflow uses the separate review page instead.

The More like this button currently navigates to `/search` without applying similarity criteria.

**Dependencies:** `ReviewCard`, `TitlePrices`, `loadReviews`, `tmdbRequest`, `userMediaApi`, `AuthContext`, `useMediaLists`, React Router, and `movietv.css`.

## `review.jsx`

### `ReviewPage()`

Renders the dedicated, persistent review submission form. The title and poster are supplied through query parameters rather than fetched again.

| Query parameter | Description |
| --- | --- |
| `title` | Display title; falls back to `Title of the Show`. |
| `poster` | Optional image URL used as the poster area's CSS background. |
| `mediaType` | Expected `movie` or `tv`; obtained directly from the query string. |
| `mediaId` | TMDB identifier; obtained directly from the query string. |

| Form field | Initial value | Description |
| --- | --- | --- |
| `title` | `''` | Required review heading. |
| `body` | `''` | Required review text. |
| `rating` | `0` | Interactive star rating, selected using `RatingStars`. |
| `tags` | `''` | Optional comma-separated tags. |
| `date` | `''` | Optional date input. |
| `specifyDate` | `false` | Controls whether the date input is displayed and used. |
| `spoilers` | `false` | Optional spoiler checkbox. |

### Internal functions

`update(key)` returns an event handler that updates a form field, reading `checked` for checkboxes and `value` for other inputs.

`handleSubmit(event)` returns `Promise<void>`. It prevents native submission and duplicate in-flight submissions, requires a rating of at least one star, and calls `saveReview()` with the media identifier, title metadata, review title, rating, and body. It also supplies parsed tags (trimmed, excluding empty values), the selected date or `null`, and the spoiler flag to the utility function.

**Integration limitation:** The `saveReview()` implementation in the previously supplied `utils/reviews.js` destructures and sends only `mediaType`, `mediaId`, `mediaTitle`, `title`, `rating`, and `text`. Tags, date, and spoiler fields are therefore not transmitted by that version of the helper. Their persistence must not be assumed.

The `saved` state is `false` initially and during submission, `true` on success, or a string describing a validation or request error. The form remains on the page and retains its entered values after success. The submit button is re-enabled once the request finishes.

**Dependencies:** `FormField`, `RatingStars`, `saveReview`, `useSearchParams`, and `review.css`.

## `profile.jsx`

### `ProfilePage()`

Displays the current authenticated user's name, bio, avatar, library and account links, and review history. The component uses `useAuth().user`, not the username in a route parameter, as the source of account identity. Ownership checks belong to the router and backend.

The profile effect resets local profile data and editing state, loads `accountApi.getProfile(signal)` when the user ID changes, and tracks loading, readiness, and failure separately. Cleanup aborts the request. A second effect retrieves `loadMyReviews()`, clears previous review data, and ignores results after cleanup.

The bio is limited to 500 characters by the textarea. Review history initially displays four reviews; See All Reviews/See Less is shown if the total exceeds four. Review rendering supports alternate field names for title and body, bounds displayed star counts to zero through five, and optionally displays a date, spoiler notice, and tags if those fields are present. The review list supports deletion, not editing, through the current UI.

### Avatar processing

| Constant | Value |
| --- | --- |
| `MAX_BIO_LENGTH` | 500 |
| `MAX_UPLOAD_SIZE` | 5 × 1024 × 1024 bytes (5 MiB) |
| `MAX_AVATAR_SIZE` | 60 × 1024 bytes (60 KiB) |
| `AVATAR_TYPES` | JPEG, PNG, WebP MIME types |
| `DEFAULT_AVATAR` | `/img/bobbyhill.jpg` |

#### `prepareAvatar(file)`

**Parameter:** Browser `File` object. **Returns:** `Promise<string>` containing a JPEG data URL. **Throws:** An `Error` or browser decoding error if the type, size, decoding, image dimensions, canvas, compression, or file reading is unacceptable.

1. Rejects unsupported MIME types and input files larger than 5 MiB.
2. Creates a temporary object URL and decodes the image.
3. Scales proportionally so the longest side is at most 256 pixels without upscaling, rounding dimensions and ensuring each is at least one pixel.
4. Draws the image on a white canvas and attempts JPEG encoding at qualities `0.85`, `0.7`, `0.55`, and `0.4`.
5. Accepts the first JPEG blob no larger than 60 KiB, then converts it to a data URL with `FileReader`. The limit applies to the binary blob, not the longer base64 string.
6. Revokes the temporary object URL in `finally`.

#### `avatarSource(value)`

Intended to return the provided string if it matches the JPEG base64 data-URL pattern, otherwise `DEFAULT_AVATAR`. **The supplied implementation currently returns the boolean pattern-test result first, making its second return statement unreachable.** As a result, the profile image does not receive the intended URL. The first return must be removed or combined with the ternary for the intended contract to hold. This document does not change the source.

### Profile actions

| Internal function | Parameters / return | Behavior |
| --- | --- | --- |
| `startEdit()` | `void` | Copies the saved bio to a draft, clears errors, and enters editing mode. |
| `saveBio()` | `Promise<void>` | Calls `accountApi.updateBio(bioDraft)`, replaces profile state with the response, and exits editing on success. |
| `uploadAvatar(event)` | File input event → `Promise<void>` | Takes the first file, clears the input so the same file can be selected again, processes and uploads it through `accountApi.updateAvatar()`, and dispatches `avatar-updated` on success. |
| `removeAvatar()` | `Promise<void>` | Calls `accountApi.removeAvatar()`, clears the local avatar, and dispatches `avatar-updated`. |
| `deleteReview(id)` | Review database ID → `Promise<void>` | Requests confirmation, calls the review deletion utility, and removes the review from local state on success. |

Profile mutations share the `busy` flag and report failures via `profileError`. Review deletion uses `reviewsError` instead. Cancel exits bio editing without submitting a request.

**Dependencies:** `AuthContext`, `accountApi`, `loadMyReviews`, `deleteReview`, `Icon`, browser image/canvas APIs, `profile.css`, and `account-settings.css`.

## `account.jsx`

### `AccountPage()`

Displays the registered email and provides username changes, password changes, personal data deletion, and full account deletion. The Two-Factor Authentication section is a placeholder, not an active security feature. The Back to Profile button uses the URL-encoded current username.

The page maintains separate error and success messages for username, password, and destructive operations. A shared `busy` flag disables mutation controls while a request is pending.

### Internal functions

| Function | Parameters / return | Behavior |
| --- | --- | --- |
| `saveUsername(event)` | Form event → `Promise<void>` | Trims the proposed username, rejects empty or unchanged values, calls context `changeUsername(next)`, and displays a specific message for HTTP 409. |
| `savePassword(event)` | Form event → `Promise<void>` | Requires at least eight JavaScript string code units and no more than 72 UTF-8 bytes, checks confirmation, then calls `accountApi.changePassword(currentPassword, newPassword)`. Clears all password-change fields on success and the current-password field on failure. |
| `destroy(removeAccount)` | `boolean` → `Promise<void>` | Requires the current password, shows a destructive-action confirmation, and invokes full deletion or data clearing as described below. |
| `clearLegacyProfile(userId)` | User ID → `void` | Removes the old `localStorage` entry `profile:${userId}` when the ID is non-null; ignores storage exceptions. |

### Destructive operations

| Action | Call | Successful navigation |
| --- | --- | --- |
| Delete All My Data | `accountApi.clearData(password)` | Alert, then `window.location.replace(profilePath)`. |
| Delete My Account | `deleteAccount(password)` from `AuthContext` | `window.location.replace('/')`. |

The data-clearing confirmation describes removal of reviews, favorites, watchlist, viewing history, bio, and profile image while preserving account credentials. Full account deletion requests removal of the account and associated data. Both successful operations remove the legacy local profile cache and perform a hard navigation to discard in-memory state. Actual deletion scope and session invalidation depend on the backend contract. The destructive-operation password is cleared after a confirmed request finishes, regardless of success.

**Dependencies:** `AuthContext`, `accountApi`, `useNavigate`, browser confirmation/alert/location APIs, and `account-settings.css`.

## Stylesheet reference

| File | Imported by | Responsibility |
| --- | --- | --- |
| `account-settings.css` | `account.jsx`, `profile.jsx` | Account panels, forms, errors, destructive buttons, avatar controls, and bio helper styling. |
| `header.css` | `header.jsx` | Logo and icon sizing, navigation buttons, avatar shape and interaction styling. |
| `home.css` | `home.jsx` | Category links, card imagery, library icon positioning, and card titles. |
| `library.css` | `library.jsx` | Scoped library heading, list tabs, and discovery panel spacing. |
| `login.css` | `login.jsx`, `signup.jsx` | Shared authentication layout, inputs, buttons, and mobile adjustments. |
| `main.module.css` | `main.jsx` | Locally scoped landing branding, tagline, action buttons, and responsive layout. |
| `mediaCardsLists.css` | `mediacards.jsx` | Favorite overlay, bookmark fill, hover, disabled and focus states, and error labels. |
| `movietv.css` | `movietv.jsx` | Responsive poster/details/reviews columns, saved-list controls, review cards, and status messages. |
| `profile.css` | `profile.jsx` | Responsive profile and review-history columns, bio, avatar, review deletion and expansion controls. |
| `review.css` | `review.jsx` | Review form grid, poster, fields, rating, side controls, submission feedback, and responsive layout. |
| `search.css` | `search.jsx`, `library.jsx` | Category and card presentation; currently identical to `home.css`. |

With the exception of `main.module.css`, these files use ordinary CSS with global selector matching. They supplement the global stylesheet and styles in `components/`. Scope new selectors to the relevant page where possible; importing a stylesheet from one component does not restrict its rules to that component.

## Maintenance guidelines

- Keep route registration, authentication guards, and account ownership checks in the routing layer. Backend authorization is required independently of frontend checks.
- Use the shared API modules for metadata and account requests, and keep media type conversion at the relevant interface boundary.
- Keep account-specific data isolated when the authenticated user changes. Preserve abort signals and cleanup guards when extending asynchronous effects.
- Preserve accessible labels, pressed states, status/error announcements, and confirmation for destructive actions.
- Treat route/query inputs and uploaded content as untrusted. Client validation and image conversion are useful but do not substitute for server validation.
- Keep the review form, review helper, and backend request schema synchronized when adding persistent review fields.
- Prefer reusable components for presentation and utilities/hooks for shared state or data processing. If moving `MediaCards` into `components/`, update all import paths, including imports outside this directory, and relocate its stylesheet as appropriate.

## Known limitations and suggested improvements


| Location | Observation / suggested action |
| `review.jsx`, `utils/reviews.js` | Tags, viewing date, and spoiler state are collected but not sent by the reviewed `saveReview()` implementation. Implement the complete contract or remove unsupported controls. |
| `movietv.jsx` | Title and review state are not cleared when a new title starts loading. A prior title's metadata or reviews can remain visible during loading or after failure; reset or key the displayed data by title. |
 `review.jsx` | The review media ID/type come from query parameters rather than the route parameters. Validate them and ensure they match the selected title; disable posting if invalid.|
| `profile.jsx` | Review retrieval has no loading state, so the empty-history message can appear before the request finishes. Add an explicit loading indicator. |
| `movietv.jsx` | Remove the unreachable local-only review workflow once the persistent workflow fully replaces it. More like this is currently only a navigation shortcut. |
| `review.jsx` | Submission is re-enabled with the original review still populated after success.
| `home.css`, `search.css` | The files are byte-for-byte identical. Consolidate their shared rules and update the three affected imports. |
| `mediacards.jsx` | Move this shared renderer to `components/MediaCards.jsx`, as its header suggests. |

## Verification scope

This README describes the supplied `pages/` archive and, for the review request contract, the previously supplied `utils/reviews.js`. The actual root routing configuration and backend implementation were not included in the pages archive. No source files were modified, and the application and tests were not executed during this documentation review.
