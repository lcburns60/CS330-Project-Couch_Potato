# Refactoring laundry list

This is a review backlog for repeated logic, markup, configuration, and styling.
Items are ordered roughly by leverage and risk, not by implementation sequence.

## High priority

- [ ] **Create one MySQL pool module.** `backend/server.js:1-38` duplicates the
      certificate loading, pool options, and startup connection check already in
      `backend/config/database.js:1-45`. Remove the unused server-side pool and
      keep pool creation/startup diagnostics in one module that routes import.
- [ ] **Centralize backend environment/configuration.** Database settings,
      `PORT`, `FRONTEND_URL`, and `JWT_SECRET` are read directly from multiple
      modules (`backend/server.js:7-38`, `backend/app.js:17-43`, and
      `backend/routes/auth.js:25-89`). Add a typed/validated config module so
      defaults, required variables, and conversions (especially `DB_PORT`) are
      defined once.
- [ ] **Centralize the frontend API client.** `VITE_BACKEND_API_URL` is read
      independently in `frontend/src/main.jsx:12-14` and
      `frontend/src/pages/login.jsx:19-23`, while requests use both `fetch`
      (`main.jsx:30-34`) and Axios (`login.jsx:29-34`). Create one client with
      `withCredentials`/`credentials: "include"` and shared error handling.
- [ ] **Extract authenticated-route handling.** The same
      `authenticated ? <Page /> : <Navigate ... />` branch is repeated for
      `/home`, `/account`, and `/profile/bobbyhill` in
      `frontend/src/main.jsx:61-87`. Add a `RequireAuth` route wrapper and, if
      needed, a `RedirectIfAuthenticated` wrapper for `/login`.
- [ ] **Create a shared session/auth hook or provider.** Auth state and the
      initial `/auth/test` request live in `frontend/src/main.jsx:25-45`, while
      login mutates that state through a prop in `frontend/src/pages/login.jsx:26`.
      Move session state, login/logout actions, and loading state into one context
      so pages do not pass auth setters through the route tree.

## Medium priority

- [ ] **Extract the shared home/search discovery panel.** `HomePage` and
      `SearchPage` both repeat the Google font links and the search/category panel
      structure (`frontend/src/pages/home.jsx:9-34` and
      `frontend/src/pages/search.jsx:7-57`). Build a `DiscoveryPanel` with props
      for showing the search input, active categories, and tab destinations.
- [ ] **Replace repeated category-tab markup with data-driven rendering.**
      Six category labels are hard-coded in `home.jsx:18-31` and again in
      `search.jsx:31-48`. Define one category model and map it to links/buttons;
      this also prevents labels and behavior from drifting.
- [ ] **Make `MediaCards` own the row shell and render sections from data.**
      `HomePage` manually repeats three `<MediaCards>` calls at
      `frontend/src/pages/home.jsx:36-40`, and `SearchPage` repeats two at
      `frontend/src/pages/search.jsx:60-63`. Pass an array of section
      definitions to a page-level component, or map over the array in each page.
- [ ] **Extract shared button/control styles.** Button and input rules are
      independently repeated in `frontend/src/pages/login.css:22-111`,
      `frontend/src/pages/movietv.css:91-131,215-260`, and
      `frontend/src/pages/profile.css:10-27`. Promote shared control tokens and
      a small set of reusable classes/components instead of maintaining separate
      copies of borders, radii, backgrounds, and typography.
- [ ] **Consolidate typography and color tokens.** `public/style/style.css:1-18`
      defines global variables, but page styles repeat literal values such as
      `#d9d9d9`, `#555`, Georgia/Spectral, and button colors throughout
      `profile.css`, `review.css`, `login.css`, and `movietv.css`. Extend the
      token set and consume it consistently.
- [ ] **Create a shared star-rating renderer.** Star strings are rendered in
      `frontend/src/pages/profile.jsx:94-95` and
      `frontend/src/pages/movietv.jsx:170-171`; the interactive SVG star path and
      five-star mapping are separately implemented in
      `frontend/src/pages/review.jsx:8-10,134-155`. Extract display and interactive
      `RatingStars` components with a common rating API.
- [ ] **Centralize review persistence and normalization.** Reading reviews is
      implemented in `profile.jsx:8-14`, while parsing, appending, and error
      handling are reimplemented in `review.jsx:35-50`. Add a review storage
      helper that owns the key, safe parsing, schema defaults, and write errors.
- [ ] **Extract repeated review-card presentation.** `MovieTv` contains
      featured and compact review layouts in `frontend/src/pages/movietv.jsx:155-203`,
      while `ProfilePage` has another review-card layout in
      `frontend/src/pages/profile.jsx:88-103`. A shared card component should
      accept variants rather than duplicating rating/title/body markup.
- [ ] **Move repeated font loading out of page JSX.** The same stylesheet links
      are embedded in `home.jsx:9-13` and `search.jsx:7-11`; `profile.css:1-2`
      and `review.css:1-2` also independently import the same font. Load fonts
      once in `index.html` or the global stylesheet.

## Lower priority / cleanup

- [ ] **Extract the SVG icon sprite from `PageHeader`.** The complete symbol
      definitions are embedded in `frontend/src/pages/header.jsx:34-99`, while
      several pages consume the same icon IDs. Move the sprite to a dedicated
      component/module and make icon usage a small reusable `Icon` component.
- [ ] **Replace placeholder route/page duplication with route metadata.**
      `main.jsx:48-87` manually lists page routes and repeats auth decisions.
      Once route guards exist, keep route definitions in a compact configuration
      array to make additions less error-prone.
- [ ] **Remove nested layout elements from reusable components.** `MediaCards`
      returns a `<main>` at `frontend/src/pages/mediacards.jsx:4-15` even though
      callers already render page-level `<main>` elements
      (`home.jsx:15` and `search.jsx:6`). Make it return only its section to
      avoid repeated/invalid document structure.
- [ ] **Unify local component state update patterns.** `MovieTv` has repeated
      toggle handlers for favorites and watchlist at
      `frontend/src/pages/movietv.jsx:72-112`. Extract a reusable toggle action
      or data-driven action list so state changes and status messages stay
      consistent.
- [ ] **Extract form field primitives.** Login and review pages each repeat
      label/input styling and controlled-field wiring
      (`frontend/src/pages/login.jsx:55-82` and
      `frontend/src/pages/review.jsx:70-129`). Shared `FormField`, `TextInput`,
      and `Textarea` primitives would reduce markup and accessibility drift.
- [ ] **Remove dead/duplicate implementation paths while refactoring.**
      `frontend/src/main.jsx:1` imports `Naivgate` and later uses it at line 78,
      while the correct `Navigate` is also imported; `/signup` is linked from
      `main.jsx:52-54` but no route is registered. Resolve these alongside route
      consolidation so duplicate navigation logic does not preserve broken paths.

## Suggested sequencing

1. Pool/config/API/auth extraction.
2. Shared discovery panel, cards, and rating/review components.
3. Global tokens and shared controls.
4. Route/icon/form cleanup and removal of dead paths.
