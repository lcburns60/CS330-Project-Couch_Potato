# Frontend Components

## Overview

The `frontend/src/components/` directory contains reusable React components for the Couch Potato application. These components provide shared user-interface elements, discovery controls and results, review presentation, authentication-based routing, and title pricing displays.

Pages compose these components rather than duplicating their presentation and interaction logic. Components that retrieve data use the interfaces in `../api/`; shared discovery state and session persistence are handled through `../utils/`, and authentication state is supplied by `../context/`.

## Directory structure

```text
src/components/
├── CouchPotatoLogo.jsx    # Application logo
├── DiscoveryFilters.css  # Discovery controls, results, and provider styles
├── DiscoveryPanel.css    # Category and search input adjustments
├── DiscoveryPanel.jsx    # Search and category controls
├── DiscoveryResults.jsx  # Discovery results and streaming provider directory
├── FilterMenu.jsx        # Advanced filter form and keyword selector
├── FormField.css         # Form field layout
├── FormField.jsx         # Labeled form field
├── Icon.jsx              # Shared SVG icon definitions and renderer
├── LoadMoreButton.css    # Pagination button styling
├── LoadMoreButton.jsx    # Reusable pagination button
├── RatingStars.css       # Interactive rating styles
├── RatingStars.jsx       # Five-star rating display and input
├── ReviewCard.jsx        # User review presentation
├── RouteGuards.jsx       # Authentication-based route restrictions
├── TitlePrices.css       # Provider cards and price display styling
├── TitlePrices.jsx       # Where-to-watch pricing section
└── README.md
```

## Component conventions

- Import default and named exports as documented below. Internal helpers are not exported and should not be imported directly by other modules.
- Pass application data and callbacks through props. Components with controlled inputs depend on their parent to update the corresponding prop after a callback fires.
- Use the API modules for network requests instead of introducing direct calls to external metadata or pricing APIs. Provider logo image URLs are a separate concern from API requests.
- Components that request data use `AbortController` in their effects to cancel obsolete requests and avoid updating state after cancellation.
- Use descriptive labels for icon-only controls and preserve the loading and error announcements (`role="status"` and `role="alert"`) where provided.
- Component stylesheets are ordinary CSS, not CSS modules. Keep selectors scoped to the relevant component to avoid unintentionally changing other pages. Some components rely on styles defined outside this directory.

## `CouchPotatoLogo.jsx`

### `CouchPotatoLogo` (default export)

Renders the application's television and remote-control logo using inline SVG rather than an image asset. The SVG uses a `140 × 110` viewBox, black outlines, and a white remote-control body. It has an accessible image label of `Couch Potato`.

| Prop | Type | Description |
| --- | --- | --- |
| `className` | `string`, optional | CSS class applied to the root SVG for sizing and positioning. |

**Returns:** A JSX SVG element. No external assets, requests, or local state are required.

```jsx
import CouchPotatoLogo from './CouchPotatoLogo';

<CouchPotatoLogo className="header-logo" />
```

## `DiscoveryPanel.jsx`

### `DiscoveryPanel` (default export)

Renders the reusable discovery control panel used by the Home, Search, and Library pages. It manages the unsubmitted search text and whether the filter menu is open, while delegating applied discovery state to the supplied controller.

| Prop | Type | Description |
| --- | --- | --- |
| `discovery` | `object` | Discovery state and control functions, described below. |
| `showSearch` | `boolean`, default `false` | Displays the search input and submit button. |
| `library` | `boolean`, default `false` | Enables library-specific controls and wording, hides the Streaming Services category, and disables search-specific options in the filter menu. |

**Returns:** A JSX section containing the category buttons, optional search form, optional filter menu, and reset control.

The component expects the following members on `discovery`:

| Member | Description |
| --- | --- |
| `filters` | Currently applied filter object. |
| `query` | Submitted text query; also used to synchronize the local search input. |
| `streaming` | Whether streaming-service directory mode is active. |
| `activeCategory` | Label of the selected category. |
| `applyFilters(next)` | Applies the filter draft returned by `FilterMenu`. |
| `selectCategory(label)` | Selects a category through the discovery controller. |
| `search(text)` | Submits the current local search text. |
| `clearAll()` | Resets the discovery controller to its default state. |

Submitting a search or selecting a category closes the filter menu. Applying filters forwards the draft and closes the menu; cancelling closes it without applying changes. The clear-all button appears when a query, active filters, or streaming mode is present. It clears the local text, closes the menu, and calls `clearAll()`.

The filter button is highlighted when filters are active outside streaming mode. Category buttons expose their selected state through `aria-pressed`.

### `categories` (named export)

An array of objects containing a `label` property, in display order:

- `Movies`
- `TV`
- `Streaming Services`
- `New & Popular`
- `Comedy`
- `Horror`

The component passes these labels to the discovery controller. The actual preset definitions and filtering behavior are not implemented in this array. Library mode omits `Streaming Services` from the rendered buttons without modifying the exported array.

**Dependencies:** `Icon`, `FilterMenu`, `hasFilters` from `../utils/discoveryState.mjs`, `DiscoveryPanel.css`, and `DiscoveryFilters.css`.

## `DiscoveryResults.jsx`

### `DiscoveryResults` (default export)

Selects which content to display based on the active discovery state. It requires a React Router context because it uses the current pathname to isolate result caches between routes.

| Prop | Type | Description |
| --- | --- | --- |
| `discovery` | `object` | Discovery controller state, including the members described below. |
| `defaultContent` | `React.ReactNode` | Content supplied by the page when discovery is inactive. |

**Returns:** The streaming provider directory, default page content, or filtered media results.

| Discovery state | Rendered content |
| --- | --- |
| `discovery.streaming` is truthy | Streaming provider directory using `discovery.filters.region`, defaulting to `US` when nullish. |
| Streaming is inactive and `discovery.isFiltered` is false | `defaultContent`. |
| Streaming is inactive and `discovery.isFiltered` is true | Filtered results based on `discovery.request`. |

For filtered results, the heading uses `discovery.query` when present, otherwise `discovery.activeCategory`, otherwise `Filtered results`. The request is serialized with `JSON.stringify()` to identify the current filter combination. The child is keyed by pathname and serialized request, so changing either remounts the results component and cancels obsolete requests.

```jsx
import DiscoveryPanel from './DiscoveryPanel';
import DiscoveryResults from './DiscoveryResults';

// Within a page, discovery and defaultContent are supplied by the page.
<>
    <DiscoveryPanel discovery={discovery} showSearch />
    <DiscoveryResults discovery={discovery} defaultContent={defaultContent} />
</>
```

### Internal component: `FilteredResults`

| Prop | Type | Description |
| --- | --- | --- |
| `request` | `object` | Applied search and filtering parameters. |
| `title` | `string` | Heading above the media results. |
| `cacheKey` | `string` | Route-specific session cache key. |
| `requestKey` | `string` | Serialized request identifier used to match cached results. |

Retrieves and displays paginated media results using `filterMedia(request, { signal })`.

1. Attempts to restore a snapshot using `readResults(cacheKey, requestKey)`. If found, it uses the accumulated results rather than automatically requesting page one again.
2. Otherwise requests page one, separating the response's `results` array from the remaining pagination metadata (`pageInfo`).
3. Appends new media using `appendUnique()` and records `requestKey`, `savedAt`, `items`, and `pageInfo` in the snapshot.
4. Persists the snapshot through `writeSession()` when it changes.
5. Requests more results only when not loading and `pageInfo.hasMore` is true. The next request forwards `pageInfo.nextPage` and `pageInfo.totalPagesByType`.

Results are rendered using `MediaCards` with `showAll`. Loading, request failure, no matches, and no matches on the loaded pages with additional pages available are distinguished. A failed request exposes a Retry button; pagination is hidden while an error is displayed and disabled during loading.

### Internal component: `StreamingServices`

Accepts a `region` string and retrieves provider metadata through `getFilterOptions({ region }, { signal })`. Provider records are consolidated using `mergeOptions(options, 'providers', 'provider_id', 'provider_name')` and displayed with names and logos when available. Logos are loaded from the TMDB `w185` image path.

The directory includes loading, empty, and error states with a retry control. It credits TMDB / JustWatch and does not display subscription plan pricing. Title-specific prices are handled separately by `TitlePrices`.

**Dependencies:** `react-router-dom`, `../api/mediaFilter.js`, `../utils/discoverySession.mjs`, `../utils/discoveryState.mjs`, `../pages/mediacards`, and `LoadMoreButton`.

## `FilterMenu.jsx`

### `FilterMenu` (default export)

Renders the advanced filter form and maintains a local draft initialized from the applied filters. It fetches filter choices, validates the draft, and returns the draft to the parent; it does not perform title discovery itself.

| Prop | Type | Description |
| --- | --- | --- |
| `filters` | `object` | Applied filters used to initialize the local draft. Defaults missing `mediaTypes` to a copy of `DEFAULT_TYPES`. |
| `query` | `string` | Current submitted search query, passed to validation. |
| `showSearch` | `boolean` | Enables the People media type and related search guidance. Does not render a title search bar. |
| `onApply` | `(draft: object) => void` | Receives the draft after `validateDraft(draft, query)` succeeds. |
| `onCancel` | `() => void` | Called when the Cancel button is selected. |
| `library` | `boolean`, default `false` | Changes sort labels and automatic-sort guidance for saved media. |

**Returns:** A JSX form containing the filter grid, status messages, and action buttons.

### Draft filter fields

| Field | Draft value | Description |
| --- | --- | --- |
| `mediaTypes` | `string[]` | `movie`, `tv`, and optionally `person`. People require a submitted text search and no title-specific filters, as indicated by the UI. |
| `sort` | `string` | `auto`, `popularity`, `relevance`, `rating`, or `newest`. `relevance` is labeled Recently saved in library mode. |
| `genreIds` | Array of IDs | Selected genres; menu labels indicate any-selected matching. |
| `providerIds` | Array of IDs | Selected streaming services; menu labels indicate any-selected matching. |
| `offerTypes` | `string[]` | `flatrate` (Subscription), `free`, `ads`, `rent`, and `buy`. |
| `fromDate`, `toDate` | `string` | Release date or first air date bounds from date inputs; empty strings represent unfilled fields. |
| `minRating`, `maxRating` | `string` | Rating bounds, with input limits of 0–10 and increments of 0.1. These are media metadata ratings, not the five-star user review scale. |
| `minVotes` | `string` | Minimum vote count; nonnegative whole-number input. |
| `originalLanguage` | `string` | One language ID from menu metadata; empty means any language. |
| `certification` | `string` | Exact US certification encoded as `movie:<certification>` or `tv:<certification>`; empty means any certification. |
| `minRuntime`, `maxRuntime` | `string` | Runtime bounds in minutes, with minimum input value of 1 and whole-number increments. Describes movie duration or reported TV episode duration. |
| `keywords` | `Array<{id: number, name: string}>` | Selected keyword records; the menu indicates any-selected matching. |

Numeric inputs update the draft with `event.target.value`, so their entered values remain strings at this UI boundary. Normalization, matching rules, and additional validation belong to the discovery utilities and filtering API. The menu does not expose a region selector.

The Automatic sort description states that regular discovery uses relevance or popularity, while library mode uses recently saved order. Selecting a certification sets its corresponding media type as the sole selection. Changing media types clears a certification unless the new selection still consists exclusively of the matching type.

### Metadata and form lifecycle

- `getFilterOptions({}, { signal })` retrieves genres and providers; the choices are combined through `mergeOptions()`. Media-specific genres are labeled as movies or TV. Previously selected IDs that are absent from the retrieved choices are retained as placeholder options.
- `getMenuMetadata({ signal })` retrieves languages and certifications. Languages use metadata labels; previous language selections can be displayed using `Intl.DisplayNames`. Certifications are grouped by media type, ordered by their metadata order, and filtered to uppercase letters, digits, and hyphens.
- Metadata requests have independent loading and error states, retry controls, and cancellation on cleanup.
- Editing a draft field clears the current validation error. Apply prevents native form submission and invokes `onApply(draft)` only if validation returns no error message.
- Reset draft restores only a copy of `DEFAULT_TYPES`, clears the validation error, and remounts the keyword picker. It does not change the parent's applied filters until Apply is selected.
- Cancel invokes `onCancel()` without applying the draft. When used by `DiscoveryPanel`, closing the menu unmounts it and discards its local draft.

### Internal component: `CheckOptions`

Renders a controlled checkbox group with a `legend`, an `options` array of `{id, label}` objects, `values` (selected IDs, default `[]`), `onChange` (receives the updated array), and optional `className` (default `''`). Checking adds an ID; unchecking removes it. It does not mutate the supplied array.

### Internal component: `KeywordPicker`

Accepts `values` (selected `{id, name}` records, default `[]`) and `onChange` (receives the updated selection array). Searches keywords through `searchKeywords(query, page, { signal })` when the user selects Find keywords or presses Enter. Blank queries are ignored and submitted text is trimmed.

A new lookup clears previous search results but preserves selected keywords. Additional pages are appended and deduplicated by keyword ID. Pagination is limited to the smaller of the reported `total_pages` and 500. Selected keywords can be removed independently of the current search. Failed requests can be retried, and obsolete requests are cancelled. Keyword names remain in draft/session state for display; the module documents that only IDs go to TMDB discovery.

**Dependencies:** `getFilterOptions`, `getMenuMetadata`, and `searchKeywords` from `../api/mediaFilter.js`; `DEFAULT_TYPES`, `mergeOptions`, and `validateDraft` from `../utils/discoveryState.mjs`. Styles are imported by `DiscoveryPanel`, not directly by this module.

## `FormField.jsx`

### `FormField` (named export)

Wraps a label and form content in a consistent field layout. It does not create the input, manage its value, or validate it.

| Prop | Type | Description |
| --- | --- | --- |
| `label` | `string` | Text displayed in the label. |
| `htmlFor` | `string` | ID of the associated input; the caller must supply a matching input ID. |
| `children` | `React.ReactNode` | Input or other form elements. |
| `className` | `string`, default `""` | Additional classes applied to the label, not the outer wrapper. |

**Returns:** A paragraph with class `form-field`, containing a label, line break, and supplied children.

```jsx
import { FormField } from './FormField';

<FormField label="Email" htmlFor="email">
    <input id="email" name="email" type="email" required />
</FormField>
```

**Stylesheet:** `FormField.css`.

## `Icon.jsx`

### `IconSprite` (named export)

Accepts no props. Renders the reusable SVG symbol definitions using a shared `0 0 24 24` viewBox and IDs of the form `icon-<name>`. Render one sprite in a shared layout containing the icons; individual `Icon` instances reference these definitions.

### `Icon` (default export)

| Prop | Type | Description |
| --- | --- | --- |
| `name` | `string` | Name of a defined SVG symbol. |
| `title` | `string`, optional | Accessible title; when provided, the SVG has image semantics. Without a title, the SVG is hidden from assistive technology. |
| `className` | `string`, default `"icon"` | CSS classes applied to the SVG. |

**Returns:** An SVG element referencing `#icon-<name>` via `<use>`. It has a default width and height of `2rem` and uses `currentColor` for its fill; individual symbols can define their own stroke or fill.

Available names: `home`, `person`, `bookmark`, `search`, `sliders`, `reviews`, and `trash`. Unknown names have no defined symbol or explicit fallback. Add new icon definitions to the internal `symbols` object.

```jsx
import Icon, { IconSprite } from './Icon';

<>
    <IconSprite />
    <button type="button" aria-label="Search">
        <Icon name="search" />
    </button>
</>
```

When an icon is decorative inside a button or link, label the interactive element rather than relying on the icon alone.

## `LoadMoreButton.jsx`

### `LoadMoreButton` (default export)

Provides consistent styling for a pagination button while leaving data retrieval and pagination state to the caller.

| Prop | Type | Description |
| --- | --- | --- |
| `children` | `React.ReactNode`, default `"Load More"` | Button content. |
| `className` | `string`, default `""` | Additional CSS classes appended to `media-load-more`. |
| Other props | Native button attributes | Forwarded to the underlying button, including `onClick`, `disabled`, and ARIA attributes. |

**Returns:** A JSX button with `type="button"`. The explicit type and composed class name override any corresponding forwarded values.

```jsx
import LoadMoreButton from './LoadMoreButton';

<LoadMoreButton disabled={loading} onClick={loadMore}>
    {loading ? 'Loading...' : 'Load More'}
</LoadMoreButton>
```

**Stylesheet:** `LoadMoreButton.css` defines the shared layout, disabled state, and hover styling.

## `RatingStars.jsx`

### `RatingStars` (default export)

Displays a five-star user rating or renders a controlled rating input.

| Prop | Type | Description |
| --- | --- | --- |
| `rating` | `number`, default `0` | Current rating; callers should supply a whole number from 0 to 5. Zero represents no selected stars. |
| `interactive` | `boolean`, default `false` | Enables the five rating buttons. |
| `onChange` | `(rating: number) => void` | Required for interactive use; receives the selected rating, or zero when the currently selected rating is clicked again. |
| `size` | `string`, default `"medium"` | Appended to `rating-stars--` to select a styling variant. |

**Returns:** A JSX span. Display mode repeats filled and empty star characters and supplies an accessible rating label. Interactive mode renders five buttons with radio roles inside a labeled radiogroup. Each button's `aria-checked` is true only when its value exactly matches the current rating; all five buttons render the same star character.

```jsx
import RatingStars from './RatingStars';

<RatingStars rating={4} />
<RatingStars rating={rating} interactive onChange={setRating} />
```

**Stylesheet:** `RatingStars.css` applies different color schemes to selected and unselected interactive buttons. Additional rating styling may be supplied elsewhere.

## `ReviewCard.jsx`

### `ReviewCard` (default export)

Displays an individual user review in a shared card layout. It uses `RatingStars` in noninteractive mode and does not retrieve, edit, or delete reviews.

| Prop | Type | Description |
| --- | --- | --- |
| `review` | `object` | Required review record with the display fields below. |
| `variant` | `string`, default `"compact"` | Appended to the CSS class `shared-review-card--`. |

| Review field | Display behavior |
| --- | --- |
| `name`, `show` | Heading uses `name`, then `show`, then `Viewer`. |
| `rating` | Converted using `Number(review.rating) || 0` and passed to `RatingStars`. |
| `title` | Review title, defaulting to `Untitled review`. |
| `date` | Optional date string rendered as supplied in a `time` element. |
| `text`, `body` | Body uses `text`, then `body`, then an empty string. |

Fallbacks use JavaScript truthiness. A valid review object must still be supplied; these fallbacks do not handle an absent `review` prop.

**Returns:** A JSX article containing the review heading, rating, title, optional date, and body.

**Dependencies:** `RatingStars`. No component-specific stylesheet is imported here.

## `RouteGuards.jsx`

Provides two named exports for authentication-aware routing. Both accept no props, call `useAuth()` from `../context/AuthContext`, and render `Checking your session...` while authentication is loading.

| Component | Authenticated | Unauthenticated |
| --- | --- | --- |
| `RequireAuth` | Renders nested routes through `Outlet`. | Redirects to `/login`, replacing the history entry and passing the current location in `state.from`. |
| `RedirectIfAuthenticated` | Redirects to `/home`, replacing the history entry. | Renders nested routes through `Outlet`. |

**Returns:** A loading paragraph, React Router `Outlet`, or React Router `Navigate` element, depending on session state.

```jsx
import { Route, Routes } from 'react-router-dom';
import { RequireAuth, RedirectIfAuthenticated } from './RouteGuards';

<Routes>
    <Route element={<RedirectIfAuthenticated />}>
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignUpPage />} />
    </Route>
    <Route element={<RequireAuth />}>
        <Route path="home" element={<HomePage />} />
    </Route>
</Routes>
```

The guards must be rendered inside the router and authentication provider. They control frontend navigation only; backend endpoints must independently enforce authentication and authorization. `RequireAuth` does not itself verify ownership of account-specific routes or implement a post-login return redirect.

## `TitlePrices.jsx`

### `TitlePrices` (default export)

Renders the title-specific **Where to watch** section using provider and pricing information returned by the backend through `getTitlePrices()`.

| Prop | Type | Description |
| --- | --- | --- |
| `tmdbId` | `number` or `string` | Positive integer TMDB title ID or its numeric string representation. |
| `mediaType` | `"movie"` or `"show"` | Pricing API media type. Convert TMDB's `tv` to `show` before passing it here. |

**Returns:** A JSX section containing the heading, loading/error/empty messages or provider cards, applicable TV pricing scope notes, and source attribution.

```jsx
import TitlePrices from './TitlePrices';

<TitlePrices tmdbId={tmdbId} mediaType={type === 'tv' ? 'show' : type} />
```

The component calls `getTitlePrices(tmdbId, mediaType, { signal })` when the ID or type changes. It clears previous data and errors, cancels obsolete requests, and memoizes display groups derived from `data.providers`. Request errors display their message; no manual retry control is implemented in this component.

### Provider and offer data used by the component

The following is the subset of response fields consumed by the UI, not a complete backend API schema.

| Provider field | Purpose |
| --- | --- |
| `tmdbProviderId` | Provider identifier used for grouping when SG alias consolidation does not apply. |
| `providerName` | Provider display name. |
| `logoUrl` | Optional provider logo URL. |
| `options` | Array of price offers. |

| Offer field(s) | Purpose |
| --- | --- |
| `type` | `sub`, `rent`, or `buy` for displayed offer categories. |
| `priceStatus`, `price`, `currency` | Known-price validation and currency formatting. |
| `priceSource` | Pricing source, including `SG` (SubscriptionGauge). |
| `sgServiceId`, `wmSourceId` | External service/source identifiers used for offer identity and SG grouping. |
| `serviceName`, `planName`, `format` | Provider and plan labels. |
| `billingInterval` | `month` or `year` for recurring-price labels and grouping; other values have no interval suffix. |
| `relationshipType`, `priceApplicability` | Metadata used to classify SG bundles and distinguish plan grouping. |
| `webUrl`, `sourceName` | Optional price link and its accessible label. |
| `priceScope` | Uncertainty indicator; `unspecified_tv_unit` triggers TV pricing warnings. |

### Price presentation rules

1. Only offers with `priceStatus === "known"`, a non-null/non-undefined price, and a finite nonnegative numeric conversion are retained. An explicitly known zero price is allowed; missing prices are not converted to zero.
2. Providers without retained offers are omitted. Provider aliases are merged by SG service ID only when all retained offers for that provider are SG subscriptions belonging to the same non-null service ID. Other providers are grouped by TMDB provider ID.
3. Offers are deduplicated within each provider group using a serialized identity. Offers are ordered by type and numeric price, and displayed in separate Subscriptions, Rent, Buy, and Bundles categories. Empty categories are omitted.
4. SG monthly and annual subscription options share a row when their service ID, plan name, currency, and relationship type match. Prices are shown as billed (`/mo` or `/yr`). Annual totals are divided by 12 for ordering only when a monthly price is not available for that row; displayed annual totals are not converted to monthly prices.
5. Prices use `Intl.NumberFormat` with the `en-US` locale and default currency `USD`. If currency formatting fails, the component displays a two-decimal number followed by the currency code. This is formatting, not currency conversion.
6. Price links are rendered only for strings beginning with `https://` (case insensitive), opening a new tab with `rel="noopener noreferrer"`. Otherwise the price is plain emphasized text.
7. TV offers with `priceScope === "unspecified_tv_unit"` are marked as scope unconfirmed. The section warns that rental and purchase prices may refer to episodes or seasons rather than the entire series.

### Internal helpers

| Function | Description / return value |
| --- | --- |
| `hasKnownPrice(option)` | Returns a boolean identifying offers that satisfy the known-price checks. |
| `displayPrice(option)` | Returns a formatted currency amount without a billing suffix. |
| `optionIdentity(option)` | Returns a JSON-serialized key containing offer type, price source, SG or WM ID, plan, interval, format, price, and URL. Used for deduplication and React keys. |
| `buildVisibleProviders(providers)` | Returns display groups with `key`, `providerName`, `logoUrl`, and sorted `options`, after filtering, grouping, and deduplication. |
| `isBundle(option)` | Returns true for SG subscriptions identified as bundles by `bundle_component`, `bundle_option`, or the word `bundle` in a service or plan name. |
| `optionLabel(option)` | Returns a plan/format label or fallback (`Subscription` or `Digital`). Expands generic bundle-with/without-ads labels using the service name when available. |
| `rowsForCategory(options)` | Returns sorted rows with `key`, `label`, `bundle`, `options`, and `sortPrice`. Groups matching SG billing periods, sorts intervals and amounts, and breaks row-price ties by label. |

### Internal components

| Component | Props | Purpose |
| --- | --- | --- |
| `ProviderLogo` | `name`, `logoUrl` | Renders a lazy-loaded logo or the provider's initial (or `?`) when unavailable or broken. Resets its error state when the URL changes. |
| `PriceAmount` | `option` | Displays one formatted price, optional billing suffix, and optional HTTPS link. |
| `PriceRow` | `row` | Displays the plan label, one or more price amounts, and any unconfirmed TV unit warning. |
| `PriceCategory` | `heading`, `rows`, `extraClass` (default `""`) | Renders a named list of price rows or returns `null` when empty. |

**Dependencies:** `getTitlePrices` from `../api/titlePrices.js` and `TitlePrices.css`.

Provider logos and availability are attributed to TMDB; prices are attributed to SubscriptionGauge and Watchmode. The component presents supplied pricing data and does not independently guarantee current prices, availability, or retailer offer scope.

## Stylesheets

| File | Imported by | Responsibility |
| --- | --- | --- |
| `DiscoveryPanel.css` | `DiscoveryPanel.jsx` | Icon category button sizing and search input margin. |
| `DiscoveryFilters.css` | `DiscoveryPanel.jsx` | Selected categories, responsive filter grid, consistent input widths, scrollable checkbox groups, filter actions, discovery messages, provider grid, and person-card styling. |
| `FormField.css` | `FormField.jsx` | Shared grid display for form fields. |
| `LoadMoreButton.css` | `LoadMoreButton.jsx` | Shared button spacing, border, hover, and disabled styles. |
| `RatingStars.css` | `RatingStars.jsx` | Color-scheme rules for checked and unchecked rating buttons. |
| `TitlePrices.css` | `TitlePrices.jsx` | Pricing section layout, responsive provider cards, logos, price rows, bundles, links, status messages, and attribution. |

`FilterMenu` and `DiscoveryResults` use discovery-specific CSS classes but do not import the discovery stylesheets directly. If either is used independently of `DiscoveryPanel`, ensure the relevant stylesheets are loaded.

## Maintenance and testing

- Keep discovery category definitions, filter controls, validation, request construction, and filtering logic consistent when adding or removing filters. Review `../utils/discoveryState.mjs` and the filtering API rather than implementing a second filtering algorithm in the components.
- Test filter Apply, Cancel, and Reset independently; verify previous selections remain visible when metadata is unavailable and that errors can be retried.
- Exercise discovery pagination, duplicate prevention, session restoration, loading/empty states, and cancellation when the active request or route changes.
- Test both authentication states and the loading state when modifying route guards. Verify sensitive operations remain protected on the backend.
- Test rating boundaries and deselection, accessible labels, icon names, disabled pagination buttons, and the link between form labels and input IDs.
- Test known zero prices separately from unknown prices, SG alias grouping, monthly/annual plan grouping, bundle labeling, missing logos, unsafe/non-HTTPS links, and unspecified TV pricing scope when changing the pricing UI.

For API request contracts, see [Frontend API](../api/README.md). This README describes the component interfaces and behavior in this directory; the full implementation contracts of the imported utilities, contexts, pages, and backend endpoints are outside its scope.
