# Public Assets and Deployment Configuration

The `frontend/public/` directory contains static assets, the global stylesheet, and the configuration file used by Azure Static Web Apps. Vite serves files in this directory from the root URL during local development and copies them into the root of the production build without bundling or hashing them.

## Directory Structure

```text
public/
├── img/
│   └── bobbyhill.jpg
├── style/
│   └── style.css
├── staticwebapp.config.json
└── README.md
```

## File Descriptions

### `img/bobbyhill.jpg`

A static image of Bobby Hill available for use by the frontend. The image can be referenced using `/img/bobbyhill.jpg` without importing it into a React component.

### `style/style.css`

Defines the shared visual styling of the application. Unlike page- or component-specific stylesheets, this file contains rules that can affect multiple pages throughout the frontend.

The stylesheet is responsible for:

- Importing the Spectral font from Google Fonts and defining shared font stacks.
- Defining CSS custom properties (design tokens) for colors, fonts, dimensions, spacing, and card aspect ratios.
- Applying global styling defaults, including the page background, box sizing, images, lists, links, and buttons.
- Styling the navigation header, logo, profile icon, library bookmark, and shared SVG icon classes.
- Defining category tabs, content rows, media card layouts, and shared review card styling.
- Styling route-loading indicators and selected account settings and login form elements.
- Providing responsive layouts through media queries at viewport widths of 900 px and 600 px. The shared card grid changes from five columns to three and then two, and header controls become smaller on narrow screens.

The stylesheet is available at `/style/style.css`. Changes to global selectors or shared CSS custom properties should be checked across all affected pages.

### `staticwebapp.config.json`

Configures the behavior of the frontend when deployed to Azure Static Web Apps.

| Configuration | Purpose |
| --- | --- |
| `navigationFallback.rewrite` | Rewrites requests that do not match deployed files to `/index.html`, allowing React Router to handle client-side routes when a user refreshes a page or opens a direct link. |
| `navigationFallback.exclude` | Excludes `/assets/*` and paths matching `/*.{svg,png,ico,json}` from the navigation fallback. |
| `globalHeaders.Referrer-Policy` | Sets `strict-origin-when-cross-origin`, which permits the full referring URL for same-origin requests, sends only the origin for cross-origin requests without a security downgrade, and omits the referrer when navigating from HTTPS to HTTP. |

This configuration applies to the deployed frontend and does not configure the Express backend or the Vite development server.

## Maintenance Guidelines

- Reference public assets using root-relative URLs, such as `/img/bobbyhill.jpg`, rather than including `/public/` in the URL.
- Keep global styles in `style/style.css` and page- or component-specific styles in the appropriate source directories when practical.
- Review the navigation fallback exclusions when adding new types of static assets to ensure missing asset requests are handled appropriately.
- Keep `staticwebapp.config.json` in the root of `public/` so Vite copies it to the root of the production build for Azure Static Web Apps.
- Do not store API keys, credentials, or other sensitive information in this directory. Its contents are intended for public distribution.
