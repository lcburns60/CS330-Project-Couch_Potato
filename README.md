# Couch Potato
https://brave-sky-03370520f.3.azurestaticapps.net

**Find the cheapest offers for movies and TV shows.**

Couch Potato is a web application for discovering movies and television shows, finding where they are available to watch, and comparing prices when pricing information is available. Users can search and filter titles, browse streaming services, maintain a personal library, and share reviews, all from one place.

Developed by Group 7 for the Fall 2026 CS 330 course at West Virginia University.

## Motivation

Finding something to watch should not take longer than watching it. With movies and television shows spread across an increasing number of streaming services, finding a particular title and determining the most affordable way to watch it can be unnecessarily time-consuming.

Couch Potato was created to reduce that frustration by bringing title information, streaming availability, and pricing into a single application. The project aims to help users make informed viewing decisions without the distractions of advertising or unnecessary tracking.

The application is intended for movie fans and television and streaming subscribers, particularly students, low-income households, and other viewers on a tight budget. By making it easier to compare viewing options, Couch Potato helps users spend less time searching and potentially less money watching the content they enjoy.

See the [project charter](docs/project-charter.md) for the original goals, scope, and team workflow.

## Build Status

[![Backend workflow](https://github.com/WVU-CS330-2026-08-Group07/cs330-2026-group7/actions/workflows/deploy-backend.yml/badge.svg?branch=main)](https://github.com/WVU-CS330-2026-08-Group07/cs330-2026-group7/actions/workflows/deploy-backend.yml)
[![Frontend workflow](https://github.com/WVU-CS330-2026-08-Group07/cs330-2026-group7/actions/workflows/deploy-frontend.yml/badge.svg?branch=main)](https://github.com/WVU-CS330-2026-08-Group07/cs330-2026-group7/actions/workflows/deploy-frontend.yml)

GitHub Actions handles automated testing and deployment for the frontend and backend. The frontend workflow also creates the production build. Both workflows deploy from `main`, and a failed test prevents deployment. The badges display the latest workflow results rather than the percentage of completed features.

### Development Progress

The application is functional, with **11 of 12 user stories completed (91.7%)** as reported on December 10, 2026. Two-factor authentication (2FA) is the remaining user story.

See the [original user stories](docs/user-stores.md) for the intended functionality.

## Screenshots

### Landing Page

![Couch Potato landing page with the product logo, login, and sign-up buttons](docs/screenshots/landing.png)

### Application Features

| Home Page | Advanced Filters |
| :---: | :---: |
| ![Home page showing recommended and trending media](docs/screenshots/home.png) | ![Filter menu showing media types, genres, providers, availability, date, rating and language controls](docs/screenshots/filters.png) |
| Browse recommended and trending titles. | Narrow results using multiple search criteria. |
| **Personal Library** | **User Profile** |
| ![Library page showing saved favorite movies](docs/screenshots/library.png) | ![Profile page showing a profile image and editable biography](docs/screenshots/profile.png) |
| Organize favorites and watchlist entries. | Customize your profile image and biography. |


### Account Management
![Manage Your Data section of account settings](docs/screenshots/account.png)

## Technologies and Frameworks

| Technology | Purpose |
| --- | --- |
| [JavaScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript), JSX, and CSS | Application logic, user interface, and styling. |
| [React](https://react.dev/) and [React Router](https://reactrouter.com/) | Frontend components, state management, navigation, and protected routes. |
| [Vite](https://vite.dev/) | Frontend development server and production bundling. |
| [Node.js](https://nodejs.org/) and [Express](https://expressjs.com/) | Backend runtime, HTTP APIs, and application services. |
| [MySQL](https://www.mysql.com/) and `mysql2` | Persistent account, library, review, provider, and pricing data. |
| JWT and bcryptjs | Session authentication and password hashing. |
| [TMDB API](https://developer.themoviedb.org/), [Watchmode API](https://api.watchmode.com/), and [SubscriptionGauge](https://subscriptiongauge.com/) | Media metadata, availability, rental and purchase offers, and subscription pricing. |
| [Vitest](https://vitest.dev/), [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/), and [Supertest](https://github.com/ladjs/supertest) | Automated frontend and backend tests. |
| [GitHub Actions](https://github.com/features/actions) | Continuous integration and deployment. |
| [Microsoft Azure](https://azure.microsoft.com/) | Static Web Apps, App Service, and Azure Database for MySQL. |

### Application Architecture

```mermaid
flowchart LR
    U[User] --> F[React frontend]
    F --> B[Express backend]
    B --> D[(MySQL: authdb)]
    B --> T[TMDB API]
    B --> W[Watchmode API]
    S[SubscriptionGauge feed] --> I[Import scripts]
    I --> D
```

The browser communicates with the Express backend, which manages authentication, persistent data, and external API requests. SubscriptionGauge data is imported into MySQL through backend scripts. Private API credentials and database credentials remain on the server rather than being embedded in the frontend.

## Features

- **Media discovery:** Browse top-rated, trending, and new-release titles or search for movies and television shows by name.
- **Advanced filtering:** Filter by media type, genre, streaming service, availability type, release or first-air date, rating, vote count, original language, runtime, keywords, and age certification.
- **Streaming availability:** Discover providers offering subscription access, free viewing, ad-supported viewing, rentals, or purchases in the United States.
- **Pricing comparisons:** View available subscription, rental, and purchase pricing information to help identify affordable viewing options.
- **Personal library:** Save titles to independent favorites and watchlist collections and search or filter saved media.
- **Recently viewed:** Revisit titles previously opened through the application.
- **Reviews:** Read and submit reviews, and delete your own reviews.
- **User accounts:** Register, log in, and personalize your profile with a biography and profile image.
- **Account and data management:** Change your username or password, clear personal application data while retaining your account, or permanently delete your account and associated data.

Couch Potato is a discovery and price-comparison application, not a streaming platform. Its recommended section uses top-rated titles rather than a personalized recommendation algorithm. Availability and pricing depend on external data coverage and freshness; missing prices do not mean that a title is free. Always verify the final price with the provider.

## Code Example

The frontend uses a shared client to retrieve media information through the backend's TMDB proxy. For example, a module under `frontend/src/pages/` can retrieve movies currently playing as follows:

```javascript
import { tmdbRequest } from "../api/tmdbClient.js";

const { results } = await tmdbRequest("movie/now_playing", {
    language: "en-US",
    page: 1
});

console.log(results.map((movie) => movie.title));
```

This sends a request to `/api/tmdb/movie/now_playing` on the Couch Potato backend. The backend adds the necessary TMDB credentials, so the frontend does not need an external API key. The frontend must have `VITE_API_BASE` configured and the backend must be running.

## Installation

### Prerequisites

- Git.
- Node.js 24.x (24.15.0 or later within the 24.x release line) and npm.
- A reachable MySQL server with TLS and certificate verification supported, such as Azure Database for MySQL.
- A TMDB API read access token and a Watchmode API key.
- A modern web browser with JavaScript and cookies enabled.

### 1. Clone the repository and install dependencies

```bash
git clone https://github.com/WVU-CS330-2026-08-Group07/cs330-2026-group7.git
cd cs330-2026-group7
npm ci
npm ci --prefix backend
npm ci --prefix frontend
```

The root dependencies include the utility used to start both applications concurrently. The frontend and backend each maintain their own dependency lockfile.

### 2. Configure the environment

Copy the example configuration files from the repository root:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

On Windows PowerShell, use `Copy-Item` instead of `cp` if preferred.

In `backend/.env`, configure the server, database, and private credentials. The following values are suitable starting points for local development:

```dotenv
NODE_ENV=development
PORT=5175
FRONTEND_URL=http://localhost:5173
BACKEND_URL=http://localhost:5175
JWT_SECRET=<generated-secret>
DB_HOST=<mysql-host>
DB_USER=<mysql-user>
DB_PASSWORD=<mysql-password>
DB_NAME=authdb
DB_PORT=3306
TMDB_READ_ACCESS_TOKEN=<tmdb-read-access-token>
WATCHMODE_API_KEY=<watchmode-api-key>
```

Generate a unique JWT signing secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

In `frontend/.env`, configure the backend URL and frontend development port:

```dotenv
VITE_API_BASE=http://localhost:5175
PORT=5173
```

Never commit real `.env` files, API keys, database credentials, or JWT secrets. Variables prefixed with `VITE_` are exposed to the browser and must not contain private credentials.

See the [backend configuration reference](backend/config/README.md) and [frontend setup instructions](frontend/README.md) for additional details.

### 3. Initialize the database

For a fresh installation, connect to the intended MySQL server using an authorized SQL client. Execute [schema.sql](backend/database_docs/schema.sql) to create the `authdb` database and its 12 tables. The script initializes schema only; it is not a migration for an existing database.

After configuring the database connection and external API credentials, initialize the provider mappings and pricing datasets in the following order:

```bash
cd backend
node scripts/importProviderMap.js
node scripts/importWatchmodeTitleMap.js
node scripts/importSubscriptionGaugePrices.js
cd ..
```

Watchmode title-specific offer caches are populated as pricing information is requested. See the [database documentation](backend/database_docs/README.md) and [import script documentation](backend/scripts/README.md) before provisioning or refreshing data.

### 4. Start the application

From the repository root:

```bash
npm run dev
```

This starts the frontend and backend concurrently. With the example configuration, the frontend is available at [http://localhost:5173](http://localhost:5173), and the backend is available at [http://localhost:5175](http://localhost:5175).

To start them separately, run `npm run dev --prefix backend` and `npm run dev --prefix frontend` in separate terminals. The backend health endpoint is available at [http://localhost:5175/health](http://localhost:5175/health); it verifies that the server responds, not that the database or external services are healthy.

### 5. Create a production frontend build (optional)

```bash
npm run build --prefix frontend
```

Vite writes the generated application into `frontend/dist/`. Set the appropriate `VITE_API_BASE` before building for a different environment.

## API Reference

The backend provides HTTP endpoints consumed by the React frontend. The API is divided into the following route groups:

| Route | Responsibility |
| --- | --- |
| `GET /health` | Basic backend health check. |
| `/auth` | Account registration, login, session verification, and logout. |
| `/account` | Profile information, profile images, credential changes, and data or account deletion. |
| `/user-media` | Favorites, watchlist, and recently viewed titles. |
| `/reviews` | Retrieve, create, and delete reviews. |
| `/api/tmdb` | Proxy requests for TMDB metadata and discovery data. |
| `/api/title-prices/:mediaType/:tmdbId` | Retrieve title-specific pricing information (`movie` or `show`). |

The detailed request methods, parameters, responses, errors, and authentication requirements are documented in the [backend routes README](backend/routes/README.md). The browser-side functions and their contracts are documented in the [frontend API README](frontend/src/api/README.md).

### Repository Documentation

| Location | Contents |
| --- | --- |
| [Backend](backend/README.md) | Server architecture, configuration, database schema reference, and maintenance. |
| [Backend services](backend/services/README.md) | Shared application logic, pricing, and external services. |
| [Database](backend/database_docs/README.md) | Schema and provisioning instructions. |
| [Frontend](frontend/README.md) | Client architecture, setup, routing, and deployment. |
| [Frontend components](frontend/src/components/README.md) | Reusable UI components and controls. |
| [Frontend context](frontend/src/context/README.md) | Authentication and shared media-list state. |
| [Frontend pages](frontend/src/pages/README.md) | Route-level screens and page behavior. |
| [Frontend utilities](frontend/src/utils/README.md) | Discovery, filtering, caching, hooks, and review utilities. |
| [Project documentation](docs/) | Charter, user stories, and design notes. |

## Tests

The frontend and backend use Vitest. Backend HTTP endpoint tests use Supertest, while frontend behavioral tests use React Testing Library and jsdom. The automated suites use mocks and fixtures for external dependencies, so a live production database and real external API credentials are not required for the existing suites.

Run both test suites independently from the repository root:

```bash
npm test --prefix backend
npm test --prefix frontend
```

Run a suite with more detailed output:

```bash
npm test --prefix frontend -- --reporter=verbose
```

The root `npm test` command is currently a placeholder, so use the two package-level test commands above. The GitHub Actions workflows run the corresponding suites before deployment.

See the [backend tests README](backend/tests/README.md) and [frontend tests README](frontend/tests/README.md) for test coverage, fixtures, and maintenance guidance.

## How to Use

1. Open Couch Potato and select **Sign Up** to create an account, or **Login** if you already have one.
2. Browse the home page for recommended, trending, or recently released titles. Use category buttons to narrow discovery by media type, streaming service, or genre.
3. Open the search page to find a particular title. Use the filter button to refine results according to your preferences, including services you already subscribe to.
4. Select a movie or television show to view its details, available providers, pricing information, and reviews. Compare available options before choosing where to watch.
5. Use the bookmark and watchlist controls to save titles. Open **My Library** to browse, search, or filter your saved movies and shows.
6. Return to the search page to find recently viewed titles, or use a title's review controls to share your thoughts.
7. Open your profile to edit your biography or profile image. Use account settings to manage credentials and personal data. Data and account deletion are permanent actions and require password confirmation.

## Contribute

Bug reports, usability feedback, and improvements are welcome. Use the repository's [issue tracker](https://github.com/WVU-CS330-2026-08-Group07/cs330-2026-group7/issues) to describe a problem or propose a change before beginning substantial work.

For code contributions:

1. Create a feature branch from the current `main` branch.
2. Implement a focused change and add or update relevant tests and documentation.
3. Run both test suites and verify that the frontend production build succeeds.
4. Submit a pull request explaining the change and how it was tested for review by the lead developer or maintainers.

Keep credentials, private user data, and generated dependencies out of commits. Follow the integration and review workflow in the [project charter](docs/project-charter.md).

### Future Improvements

The following are proposed areas for continued development, drawn from the remaining user story and existing directory-level documentation:

- [ ] **Two-factor authentication:** Implement the remaining account-security user story.
- [ ] **Authentication resilience:** Distinguish session-verification network failures from unauthenticated sessions and communicate unconfirmed logout attempts. See [context documentation](frontend/src/context/README.md).
- [ ] **Review functionality:** Complete or remove unsupported review form fields, validate title identifiers, and improve post-submission behavior. See [page documentation](frontend/src/pages/README.md).
- [ ] **Search and discovery reliability:** Improve handling of stale title details, cached discovery state, and partial failures when retrieving recently viewed titles. Clarify page-local sorting limitations. See [utility documentation](frontend/src/utils/README.md) and [page documentation](frontend/src/pages/README.md).
- [ ] **Shared frontend APIs and components:** Consolidate review requests into the shared API client, improve environment validation, and reduce duplicate media-card and stylesheet logic. See the [frontend README](frontend/README.md) and [page documentation](frontend/src/pages/README.md).
- [ ] **Expanded integration testing:** Add page-level coverage for profile, account, review, and library operations, and isolated end-to-end tests for real authentication cookies, authorization, and cross-origin deployment. See the [frontend tests README](frontend/tests/README.md).

## Credits

Couch Potato was developed by the West Virginia University CS 330 Fall 2026 Group 7 team:

- Austin Estocsin
- Caitlynn Headrick
- Hunter Zollinger
- Logan Burns
- Michael Tarley
- Sean Lauritzen
- William Lindsley

Special thanks to the following projects and data providers:

- [xPostForecast](https://github.com/tdevine1/xPostForecast) by tdevine1, used as a template repository.
- [The Movie Database (TMDB)](https://www.themoviedb.org/) for its free API access for non-commercial use and its movie and television metadata, artwork, and discovery information. Provider availability data from TMDB is supplied by JustWatch.
- [Watchmode](https://www.watchmode.com/) for its free API tier, streaming source information, title mappings, and available pricing data.
- [SubscriptionGauge](https://subscriptiongauge.com/) for making its subscription pricing information accessible through its machine-readable [`llms.txt`](https://subscriptiongauge.com/llms.txt) feed, which the project retrieves through an import script.
- [Akash's README guide](https://meakaakka.medium.com/a-beginners-guide-to-writing-a-kickass-readme-7ac01da88ab3) and [GitHub's Markdown documentation](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax) for the organization and formatting of this README.

This product uses the TMDB API but is not endorsed or certified by TMDB.
Llms were used in the creation of this project.

## License

This project is licensed under the MIT License.
See the [LICENSE](LICENSE) file for details.

### Third-Party Services and Content

The MIT License does not extend to third-party APIs, data,
images, trademarks, or other externally sourced content.

Couch Potato relies on the following third-party services,
which are subject to their respective terms of use:

- [TMDB](https://developer.themoviedb.org/docs/faq)
- [Watchmode](https://api.watchmode.com/tc)
- [SubscriptionGauge](https://subscriptiongauge.com/)

Couch Potato is currently intended for educational and
non-commercial use. Anyone seeking to commercially deploy
a modified or unmodified version of this application is
responsible for obtaining the necessary third-party licenses
and permissions.