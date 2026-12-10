# Couch Potato — Frontend

## Overview

Couch Potato is a movie and television discovery application that allows users to search for titles, explore streaming availability and pricing, maintain personal media lists, and write reviews. This directory contains the browser-facing application, built with React, React Router, and Vite.

The frontend handles presentation, navigation, client-side state, input validation, and communication with the application's backend. The backend is responsible for persistent user data, authentication and authorization, and access to external metadata and pricing services. The frontend does not connect directly to the database or require external service API keys.

This README describes the frontend as a whole. The linked directory-level READMEs provide detailed component, function, API, and test documentation.

## Application features

- Account registration, login, logout, profile customization, and account settings.
- Home and search pages with movie and television discovery, category presets, and streaming-provider browsing.
- Filters for media type, genres, language, release or first-air dates, ratings, runtime, keywords, age certification, and streaming availability.
- Title-detail pages with metadata, reviews, streaming offers, and available pricing information.
- Account-specific favorites, watchlist, and recently viewed titles.
- Review creation and deletion of the authenticated user's own reviews.
- Pagination, request cancellation, and discovery session caching to improve responsiveness and navigation.

The application targets the United States for streaming availability and pricing. Provider availability and prices depend on the data returned by the backend and are not guaranteed to represent every current offer.

## Technology stack

| Technology | Responsibility |
| --- | --- |
| JavaScript, JSX, and ES modules | Application logic and component definitions. |
| React 19 and React DOM | Rendering, state management, hooks, and context providers. |
| React Router DOM 7 | Browser-based navigation, nested layouts, and route guards. |
| Vite 8 and `@vitejs/plugin-react` | Development server, JSX transformation, and production bundling. |
| Fetch API | Browser-to-backend HTTP requests, including session credentials. |
| CSS | Global, page-specific, and component-specific styling. |
| Vitest 5 | Automated frontend tests. |
| React Testing Library and jsdom | Component, hook, and browser-like behavioral testing. |
| Oxlint | Static analysis of JavaScript and JSX. |
| Azure Static Web Apps | Static frontend hosting and SPA navigation fallback configuration. |

See [`package.json`](package.json) for declared dependency ranges and [`package-lock.json`](package-lock.json) for the exact resolved versions. Axios is also declared in the manifest, although the current API clients use `fetch`.

## Directory structure

```text
frontend/
├── .env.example
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
├── public/
│   ├── img/
│   ├── style/
│   ├── staticwebapp.config.json
│   └── README.md
├── src/
│   ├── main.jsx
│   ├── api/
│   ├── components/
│   ├── context/
│   ├── pages/
│   └── utils/
├── tests/
│   ├── helpers/
│   ├── *.test.js / *.test.jsx / *.test.mjs
│   └── README.md
└── README.md
```

### Directory documentation

| Directory | Responsibility |
| --- | --- |
| [`public/`](public/README.md) | Static images, the global stylesheet, and Azure hosting configuration. |
| [`src/api/`](src/api/README.md) | Backend API clients, TMDB proxy requests, pricing requests, and the media-filtering facade. |
| [`src/components/`](src/components/README.md) | Reusable UI components, discovery controls, pricing display, and route guards. |
| [`src/context/`](src/context/README.md) | Shared authentication and saved-media list state. |
| [`src/pages/`](src/pages/README.md) | Route-level screens, page-specific logic and styles, and media cards. |
| [`src/utils/`](src/utils/README.md) | Filtering algorithms, discovery state and caching, hooks, and review requests. |
| [`tests/`](tests/README.md) | Automated API, utility, context, component, and hook tests. |
| [`tests/helpers/`](tests/helpers/README.md) | Controllable promises and React-aware asynchronous test helpers. |

## Getting started

### Prerequisites

- Node.js and npm. Node.js **24.15.0 or later within the 24.x release line** is a compatible choice for the dependencies resolved in the supplied lockfile, including Vite, Vitest, and jsdom. In particular, jsdom's requirements are stricter than Vite's minimum Node version. Check the lockfile again when upgrading dependencies.
- A configured and running Couch Potato backend for interactive application use. Refer to the [backend documentation](../backend/README.md) for its setup, environment variables, database, and external services.
- A modern browser with JavaScript and cookies enabled.

The automated frontend tests generally mock their external dependencies and do not require a running backend.

### Installation

From the repository root:

```sh
cd frontend
npm ci
```

`npm ci` installs dependencies from the committed lockfile. Use `npm install` when intentionally adding or updating dependencies, and commit the corresponding manifest and lockfile changes together.

### Environment configuration

Create a local `.env` file in `frontend/` using [`.env.example`](.env.example) as a starting point.

PowerShell:

```powershell
Copy-Item .env.example .env
```

Bash or similar shell:

```sh
cp .env.example .env
```

The example local configuration is:

```dotenv
VITE_API_BASE=http://localhost:5175
PORT=5173
```

| Variable | Required? | Description |
| --- | --- | --- |
| `VITE_API_BASE` | Yes | Backend base URL. Use the actual backend origin for the environment, including its scheme and port if applicable. Do not append an individual endpoint such as `/auth/login` or `/api/tmdb`. |
| `PORT` | No | Vite development server port. Defaults to `5173` when no nonempty value is provided. |

`vite.config.js` loads environment variables for the active Vite mode with `loadEnv(mode, process.cwd(), "")`. The `PORT` variable configures the development server; the `VITE_API_BASE` variable is exposed to browser code through `import.meta.env`.

Variables prefixed with `VITE_` are public build-time configuration. Never store API tokens, database credentials, JWT signing secrets, or other private values in them. Set the backend URL before starting the development server or creating a production build. Restart Vite after changing the development environment.

The API clients expect `VITE_API_BASE` to be defined; a missing value can cause an exception during module initialization.

### Run locally

Start the backend separately, then run:

```sh
npm run dev
```

With the example environment, open `http://localhost:5173`. Vite is configured with `strictPort: true`, so it reports an error rather than automatically switching to another port if the configured one is occupied.

The backend must allow the actual frontend origin and support credentialed browser requests. If either application's port or hostname changes, update the relevant backend and frontend configuration together. Use consistent hostnames, such as `localhost`, during local development to avoid unnecessary cookie and origin mismatches.

## npm commands

Run these commands from `frontend/`.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the locked dependencies. |
| `npm run dev` | Start the Vite development server with hot updates. |
| `npm run build` | Bundle the production application into `dist/`. |
| `npm run preview` | Serve the generated production build locally for inspection. Run the build first. |
| `npm run lint` | Run Oxlint on the frontend source. |
| `npm test` | Run the automated Vitest suite once. |

Additional useful test commands:

```sh
# Run one test file
npm test -- tests/mediaFilter.test.mjs

# Run tests in watch mode
npx vitest

# Run all tests once with more detailed reporting
npm test -- --reporter=verbose
```

Preview is intended for local build verification, not as the production hosting service. Code coverage is not configured as a package script, and the manifest does not declare a Vitest coverage provider; install and configure a compatible provider before relying on coverage commands in CI.

## Application architecture

### Entry points and global configuration

| File | Responsibility |
| --- | --- |
| `index.html` | HTML document shell, page title, global stylesheet and font links, root element, and entry-module reference. |
| `src/main.jsx` | React mounting, provider hierarchy, route configuration, access guards, shared layout, and fallback page. |
| `vite.config.js` | React plugin and environment-dependent development server settings. |
| `package.json` | Dependencies, module type, and npm scripts. |
| `package-lock.json` | Reproducible dependency resolution. |
| `.env.example` | Example backend URL and frontend development port. |

`index.html` defines the `root` element and loads `/src/main.jsx`. The entry module uses `createRoot()` and wraps the application in `StrictMode`. The application is organized as follows:

```text
StrictMode
└── App
    └── AuthProvider
        └── BrowserRouter
            └── MediaListsProvider
                └── Routes
                    ├── Landing page
                    ├── Guest-only routes
                    │   └── RedirectIfAuthenticated
                    ├── Protected routes
                    │   └── RequireAuth
                    │       └── Layout
                    │           ├── IconSprite
                    │           ├── PageHeader
                    │           └── Outlet (active page)
                    └── 404 fallback
```

`AuthProvider` supplies the current user and session status. `MediaListsProvider` depends on that authentication state and scopes its saved-list state to the active account. Keep this dependency in mind when moving or adding providers. React Strict Mode may repeat development-only lifecycle checks, so effects should implement appropriate cleanup.

### Separation of responsibilities

```text
Browser / React Router
        |
        v
Pages <----------> Shared components
  |                       |
  +--------+--------------+
           v
   Contexts and utility hooks
           |
           v
   API clients / filtering facade
           |
           | credentialed HTTP requests
           v
   Couch Potato backend
           |
           +--> Persistent account and media data
           +--> External metadata and pricing services
```

This is a conceptual data-flow diagram, not a mandatory import hierarchy. Pages and components can use API clients directly where appropriate. Pure utility functions can execute locally without network access.

- **Pages** coordinate screen-specific behavior and compose reusable components.
- **Components** render shared controls and presentation logic, including discovery results and pricing offers.
- **Contexts** manage authentication and saved-list state shared between screens.
- **Utilities** provide reusable algorithms, request orchestration, hooks, and session caching.
- **API modules** centralize frontend HTTP contracts. The filtering facade connects the independent filtering core to the TMDB proxy client. The review request helper currently resides in `utils/`.

Keep network transport, reusable algorithms, and UI rendering separate where practical. This reduces duplicated logic and allows tests to substitute external dependencies.

### Authentication and data ownership

`AuthProvider` verifies the existing session through the backend when mounted. Login updates the provider using the session response, and authentication state controls route access and shared account-specific UI.

HTTP clients include browser-managed credentials using `credentials: "include"`. Authentication and authorization must be enforced by the backend, not just by React route guards. Client-side guards improve navigation and user experience but are not a security boundary.

Saved-media list state is isolated by authenticated user. `OwnProfileRoute()` prevents the frontend from displaying another username's profile or library by redirecting to the active user's corresponding route. Do not treat this redirect as a substitute for backend ownership checks.

Discovery settings and results can be stored in browser session storage through the discovery utilities. Persistent favorites, watchlist entries, viewing history, account details, and reviews are handled through backend requests rather than treating browser state as the authoritative database.

### Routing

The route hierarchy is defined in [`src/main.jsx`](src/main.jsx). Routes use `BrowserRouter`, so production hosting must support direct navigation to nested URLs.

| Path | Page | Access |
| --- | --- | --- |
| `/` | `MainPage` | Public |
| `/login` | `LoginPage` | Guest only |
| `/signup` | `SignUpPage` | Guest only |
| `/home` | `HomePage` | Authenticated |
| `/search` | `SearchPage` | Authenticated |
| `/movies/:slug` | `MovieTv` | Authenticated |
| `/shows/:slug` | `MovieTv` | Authenticated |
| `/movies/:slug/reviews/new` | `ReviewPage` | Authenticated |
| `/shows/:slug/reviews/new` | `ReviewPage` | Authenticated |
| `/account` | `AccountPage` | Authenticated |
| `/profile/:username` | `ProfilePage` | Authenticated, own account |
| `/profile/:username/library` | `LibraryPage` | Authenticated, own account |
| `*` | 404 fallback | Public |

The `:slug` route parameter is used as a title identifier by the title-detail page. Review creation also uses query parameters for title information. See the [pages README](src/pages/README.md) for those contracts.

`RequireAuth` redirects unauthenticated users to `/login` and supplies the attempted location in router state. `RedirectIfAuthenticated` sends authenticated users away from login and signup to `/home`. The shared header and icon sprite are rendered only inside the protected layout. The `publicRoutes` array currently contains no additional routes.

## Backend communication

All backend paths below are relative to `VITE_API_BASE`.

| Module | Backend interface |
| --- | --- |
| `src/api/client.js` | `/auth/*`, `/account/*`, `/user-media/*`; shared `apiRequest()` and `ApiError`. |
| `src/api/tmdbClient.js` | `GET /api/tmdb/:path`; encoded metadata queries and optional cancellation. |
| `src/api/titlePrices.js` | `GET /api/title-prices/:mediaType/:id`; title pricing and optional cancellation. |
| `src/api/mediaFilter.js` | Filtering facade; uses the TMDB client through the utility filtering core. |
| `src/utils/reviews.js` | `/reviews` and related review routes; loading, submission, and deletion. |

For endpoint-specific parameters, response types, and error handling, consult the [API README](src/api/README.md) and [utilities README](src/utils/README.md).

TMDB generally uses `movie` and `tv` as media types, while the title-pricing API accepts `movie` and `show`. Preserve the conversion between these conventions at the appropriate interface.

Keep external provider credentials on the backend. Media metadata should be requested through the backend TMDB proxy rather than adding direct browser requests containing a TMDB token. Components that display external images or provider links may still use public URLs supplied by metadata or pricing responses.

## Styling and assets

The global stylesheet is loaded from `/style/style.css` by `index.html`. Page and component modules import more specific CSS, with `main.module.css` providing CSS-module styling for the landing page.

Assets in `public/` are served at root-relative URLs during development and copied to the production output without hashing. For example, the default profile image is available at `/img/bobbyhill.jpg`. Use the [public README](public/README.md) for additional asset and deployment details.

The HTML document loads Inter and Lobster from Google Fonts; the shared stylesheet also imports Spectral. Remote fonts and media assets may not be available without internet access.

## Testing and quality checks

The `tests/` directory contains 19 test files and two helper modules. Tests cover API contracts, authentication forms and contexts, route guards, discovery and filtering, session storage, saved lists, recent history, reusable components, and title pricing.

Vitest runs pure utility and API tests in its default environment, while React tests that need a DOM declare `// @vitest-environment jsdom`. React Testing Library exercises rendered behavior; mocked clients, injected request functions, and controllable promises allow tests to simulate network failures, cancellation, and races without contacting production services.

Before submitting changes, run:

```sh
npm run lint
npm test
npm run build
```

Check the affected UI manually against a configured backend when modifying authentication, account operations, or discovery flows. Mocked tests do not establish that live CORS, cookies, external services, or database behavior are working.

See the [test suite README](tests/README.md) and [helper README](tests/helpers/README.md) for coverage by file, testing conventions, and examples.

## Production build and deployment

Create the frontend build with the backend URL appropriate to the deployment environment:

```sh
npm ci
npm run build
```

Vite generates the static output in `dist/`, including bundled JavaScript and CSS, `index.html`, and files copied from `public/`. The backend must be deployed and configured separately.

The project includes [`public/staticwebapp.config.json`](public/staticwebapp.config.json) for Azure Static Web Apps. It rewrites navigation requests to `/index.html`, excluding `/assets/*` and paths matching `/*.{svg,png,ico,json}`, so React Router can resolve client-side routes. It also sets the global `Referrer-Policy` header to `strict-origin-when-cross-origin`.

For a deployment that builds from this directory:

- Use `frontend/` as the application directory relative to the repository root.
- Use `dist/` as the build output relative to the application directory.
- Provide `VITE_API_BASE` in the frontend build environment with the deployed backend URL.
- Configure the backend to accept requests from the deployed frontend origin, including credentials and appropriate cookie settings.
- Verify direct navigation and refresh on protected routes, session handling, and static asset retrieval after deployment.

Changing a Vite client environment variable after the static bundle is built does not alter that bundle; rebuild and redeploy to apply changes. Use HTTPS for production frontend and backend origins.

The frontend archive does not include repository-level CI workflows or the backend hosting configuration. These deployment notes describe the frontend's build and hosting requirements, not the exact configuration of an existing Azure pipeline.

## Troubleshooting

| Symptom | Checks |
| --- | --- |
| Vite reports an occupied port. | Stop the existing process or change `PORT`; update the backend's allowed frontend origin accordingly. |
| Blank page or error involving `.replace()` during startup. | Confirm `VITE_API_BASE` is set before starting Vite or building. |
| Failed requests or connection errors. | Confirm the backend is running and that its URL matches `VITE_API_BASE`. Inspect the browser's Network tab. |
| CORS errors or login succeeds but the session is not recognized. | Check backend origin configuration, credential support, cookie attributes, browser restrictions, and consistent hostnames. |
| Refreshing a nested route on the deployed site returns a server 404. | Verify the SPA navigation fallback configuration was copied into the deployed output and is honored by the host. |
| Search or pricing results are missing. | Check backend proxy/service responses, request errors, and active filter criteria. Missing pricing information is not necessarily a zero-price offer. |
| Dependency installation or tests report incompatible Node versions. | Compare the active Node version to the engine constraints in the lockfile, particularly Vitest and jsdom. |

## Development and maintenance guidelines

- Add reusable UI to `components/`, route-level screens to `pages/`, shared state to `context/`, reusable logic to `utils/`, and backend request interfaces to `api/`.
- Use existing API clients and shared components instead of creating duplicate implementations.
- Keep account-specific state isolated when users log out or switch accounts.
- Validate form and filter input for usability, but rely on backend validation and authorization for security.
- Cancel obsolete requests or prevent stale results from updating state when navigation or search criteria change.
- Preserve existing public module contracts when refactoring, or update their callers, tests, and directory documentation together.
- Add regression tests for bug fixes and new behavior, emphasizing externally observable results.
- Do not commit secrets, installed `node_modules/`, or generated build output unless a specific repository policy requires otherwise.

### Current maintenance notes

The following observations are based on static inspection of the supplied frontend snapshot:

- The HTML shell references `/favicon.svg`, but no matching file is present in `public/`. Add the intended favicon or remove the unused reference.
- API clients initialize their base URL with `.replace()` before handling a missing environment variable. Validate the raw value first to produce clearer configuration errors.
- `login.jsx` imports Axios without using it. The frontend API clients use Fetch; confirm no other consumers need Axios before removing the import and dependency.
- Azure's explicit navigation fallback exclusions do not include JPG or CSS extensions. Test missing and valid static-asset requests before changing those patterns.
- The review helper uses its own Fetch implementation rather than `apiRequest()`. Consolidating request conventions is a possible future refactor.

These notes are not changes to the application. Refer to the directory READMEs for more localized observations.

## Related documentation

- [Backend README](../backend/README.md): backend configuration, API implementation, and persistent data.
- [Frontend directory documentation](#directory-documentation): detailed internal interfaces and maintenance guidance.

Update this root README when the setup process, dependencies, route hierarchy, architecture, or deployment requirements change. Keep detailed function and component documentation in the corresponding directory READMEs.
