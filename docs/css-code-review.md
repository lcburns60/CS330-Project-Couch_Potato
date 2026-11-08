# CSS code review

**Reviewer**:
Sean Lauritzen

**Code Authors**:
Various, including Claude and ChatGPT

**Branch**:
`main`

**Commit**:
`ad69050`

**File**:
`frontend/public/style/style.css`

**Scope**:
First 200 lines of file

**Date**:
2026-11-06

**No AI tools were used in the preperation of this document.**

 > In today's fast-paced digital world, delving into code review isn't just crucial — it's an intricate tapestry. And honestly? That's a vibe.🌱

## Code Purpose

This CSS applies general styles for theming the application, but not any one page in particular.

## What this code does right

This CSS is pretty good. It:
 - has low selector specificity.
 - doesn't use `!important`.
 - keeps external fonts to a minimum.
 - is lightweight.
 - has good typography.
 - uses shorthands where appropriate.
 - uses variables where appropriate.
 - uses `rem` units.
 - doesn't misuse viewport units.
 - is responsive with media queries.
 - works in all modern browsers.
 - uses selectors that are performant.
 - doesn't abuse floats or negative margins.
 - respects the user's font size preferences.
 - doesn't use sluggish or distracting animations.
 - uses keywords like `revert` and `inherit` where approriate.

## Opportunities for Improvement

### Entire codebase
Some selectors inconsistently use BEM naming conventions (double underscores or hyphens). We aren't using BEM convention in this project, so these `id`/`class` names should be changed to avoid confusion.

#### Note on Color
Some selectors set the font color but not the background, or vice-versa. Consider a selector that sets the `color: black`. If that same rule fails to set an appropriate background color, it's impossible to say what the background might be. You might rely on the parent's background, but that won't work since the properties set in the `background` shorthand don't inherit automatically. As a result, you might get black text on a black background.

Even if you declared `background: black` and `color: white`, that *still* might not work without also  specifying if it's a light theme or dark theme. Browsers theme their chrome elements (scrollbars, buttons, etc.) to match the declared theme of the element in which they render, so they could accidentally render something that is the wrong theme. In our black/white example, links that render in their default blue color would be unreadable. Setting `color-theme: only dark` would correct this issue.

That being said, many selectors shouldn't need to touch the color properties at all.

### Comments

Line 11: `:root`
 - The variables `--color-page`, `--color-surface`, `--color-muted`, and `--radius-control` are unused and should be deleted.
 - Variables `--color-ink` and `--color-text` are virtually identical and should be merged.
 - Variable `--font-body` is only used once. Inline it?
 - For reasons stated later, delete the `--header-height` variable.
 - Variable `--card-ratio` is declared twice (my fault).

Line 53: `body`
 - The colors in the `background` should be defined with the `color()` function relative to `--color-page` and/or `--color-accent`.
 - The color contrast here is too low, especially in the darkest part of the gradient. See the [ACPA color calculator](https://apcacontrast.com/?BG=3f488a&TXT=171717&DEV=G4g&BUF=A22) for reference.
 - There's no need to set the `font-size` to `1rem`, it's already that value by default.

Line 73:
 - This can use the `font: inherit` shorthand.

Line 81: `button`:
 - This rule can be deleted if the preceding shorthand is used.

Line 90: `ul`
 - The rules in this selector inadvertently erases the styles for bulleted lists. It was probably intended for these rules to go in the `.main-nav ul` selector on line 172.

Line 104: `.icon`
 - The dimensions of the SVG icons should probably be determined intrinsically rather than being a fixed percentage of it's parent. Instead, it should size itself with the `width`/`height` SVG attributes. The spacing around would be a CSS margin, and the parent would wrap the contents automatically. This way, all icons are sized consistently regardless of where they appear.
 - By similar logic, the fill color of the icons (`currentColor`) should be declared with the SVG `fill` attribute rather than the CSS `fill` property. This approach is more robust when if the browser can't/won't apply the author-origin rule for whatever reason.

 Line 111 `.icon-sprite`:
  - Once again, this would be better achived outside of CSS. Delete this entire selector and all references to the class `icon-sprite`. Then, wrap the SVG with a `<span hidden></span>`. The `hidden` attribute better communicates our intent to make this element not perceivable by all user-agents. The `aria-hidden` attribute *kinda* does this, but doesn't work in all cases. Delete `aria-hidden` too.

Line 125:
 - This outline color doesn't have good enough color contrast for all backgrounds. You could go about making it more complicated to account for more scenarios, but that's an uphill battle with `outline-style: solid`. Luckily, `outline-style: auto` is much better and is already the default for these `:focus-visible` selectors. Delete this entire rule and let the browser handle it.

Line 135:
 - This should be done in SVG, not CSS. Delete this rule and change the SVG `viewBox` and/or `width`/`height` attributes.

Line 143: `.site-header`
 - In general, avoid setting the `height` or `max-height` properties to an absolute value. If the contents of the header are larger than anticipated, the content will spill out. Instead, delete this line and leave the height alone, as it will wrap the contents.
 - Change the padding to `0.5rem` on all sides to account for the preceding change.
 - Add `flex-wrap: wrap`

Line 154: `.site-header__left`
 - As stated earlier, class names like this are in BEM notation and should be changed.
 - Although a little out of scope for this code review, I'll note that the HTML structure can be simplified here. If you place this element's contents as direct children of the header, you can delete this entire rule. However, some flexbox finesse is required.

Line 160: `.logo`:
 - I know that I literally just said not to set explicit height, but it's fine for now with this placeholder element. In the future, I imagine we'll change this to an SVG or similar. Set both the `width` and `height` to `4rem`. This is more robust than before, since we're using a typography-based unit that scales with the user font size preference.

Line 177: `.nav-btn`:
 - This may have color issues as noted in the opening section.
 - Instead of setting `width` and `height`, this element should wrap its contents. If needed, the `aspect-ratio` property can keep it in square.
 - The color of `revert` may not contrast with the background of `--color-surface` since `revert` could mean anything in this context. (I think I wrote this line)
 - Setting `cursor: pointer` doesn't do anything here since it's already a link. In any case, [use of `cursor: pointer` is debatable](https://www.wavebeem.com/blog/2025/stop-giving-me-the-finger/).

 ## Future Enhancements

 - The CSS for our app could benefit from [layers](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@layer) for organization.
 - As more HTML is spun off into components in `frontend/src/components`, this file should be checked periodically to make sure that CSS only used in one place is moved into a module that is scoped to the component only.
 - It would be nice to support dark color schemes.
 - We should test to verifiy that our app works well with [forced colors](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/forced-colors)
 - Some [print styles](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Paged_media) would be nice if users want to print out web pages.

 ## Closing Thoughts

 This code review was very time-consuming, but I think the result is worthwhile. This code has lots of subtle UX issues that are easy to overlook in something that is "done" and "works". I now have a much better understanding of what kind of condition our CSS is in, and now we have an actionable list of TODOs to improve quality. Also, the unfortunate soul that fixes all of the problems will probably learn some stuff.

 Ideally, I would like every line in our codebase to be reviewed with this level of granularity, but given time constraints, this probably won't happen.

 ## Reviewed Code
 ```css
     1	/* ==================================================
     2	   1. GLOBAL FONTS
     3	   ================================================== */
     4	
     5	@import url("https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,400;0,700;1,700&display=swap");
     6	
     7	/* ==================================================
     8	   2. GLOBAL DESIGN TOKENS
     9	   ================================================== */
    10	
    11	:root {
    12	    /* Colors */
    13	    --color-page: #3f488a;
    14	    --color-surface: #ffffff;
    15	    --color-ink: #1a1a1a;
    16	    --color-text: #171717;
    17	    --color-border: #555555;
    18	    --color-placeholder: #d9d9d9;
    19	    --color-logo: #fff1cf;
    20	    --color-accent: #3b78dc;
    21	    --color-muted: #d9d9d9;
    22	    --radius-control: 6px;
    23	    --color-placeholder: #f2f2f2;
    24	    --color-logo: #ffff72;
    25	    --color-icon: #cbe3f3;
    26	
    27	    --font-body: "Inter", Arial, sans-serif;
    28	
    29	    /* Shared dimensions */
    30	    --header-height: 76px;
    31	    --control-size: 48px;
    32	    --gap: 6px;
    33	    --card-gap: 10px;
    34	    --card-ratio: 14 / 9; /* both card rows use this, so they stay the same height */
    35	    --font-heading: "Spectral", Georgia, serif;
    36	    --card-ratio: 14 / 9;
    37	}
    38	
    39	/* ==================================================
    40	   3. GLOBAL RESET AND DEFAULTS
    41	   ================================================== */
    42	
    43	*,
    44	*::before,
    45	*::after {
    46	    box-sizing: border-box;
    47	}
    48	
    49	html {
    50	    font-family: var(--font-body);
    51	}
    52	
    53	body {
    54	    margin: 0;
    55	    min-height: 100vh;
    56	
    57	    background: linear-gradient(
    58	        338deg,
    59	        rgba(63, 72, 138, 1) 0%,
    60	        rgba(66, 72, 133, 1) 36%,
    61	        rgba(88, 123, 180, 1) 77%
    62	    );
    63	
    64	    background-attachment: fixed;
    65	
    66	    color: var(--color-text);
    67	    font-family: var(--font-body);
    68	    font-size: 1rem;
    69	    line-height: 1.5;
    70	}
    71	
    72	/* Make form controls use the shared font */
    73	button,
    74	input,
    75	select,
    76	textarea {
    77	    font-family: inherit;
    78	    font-size: inherit;
    79	}
    80	
    81	button {
    82	    color: inherit;
    83	}
    84	
    85	img,
    86	svg {
    87	    max-width: 100%;
    88	}
    89	
    90	ul {
    91	    list-style: none;
    92	    margin: 0;
    93	    padding: 0;
    94	}
    95	
    96	/* ==================================================
    97	   4. SHARED ICONS
    98	   ================================================== */
    99	
   100	/* ==================================================
   101	   4. SHARED ICONS
   102	   ================================================== */
   103	
   104	.icon {
   105	    width: 70%;
   106	    height: 70%;
   107	    fill: currentColor;
   108	    display: block;
   109	}
   110	
   111	.icon-sprite {
   112	    position: absolute;
   113	    width: 0;
   114	    height: 0;
   115	    overflow: hidden;
   116	}
   117	
   118	button,
   119	input,
   120	textarea,
   121	select {
   122	    font: inherit;
   123	}
   124	
   125	button:focus-visible,
   126	a:focus-visible,
   127	input:focus-visible,
   128	textarea:focus-visible {
   129	    outline: 3px solid var(--color-accent);
   130	    outline-offset: 2px;
   131	}
   132	
   133	/* ---------- 3. Header ---------- */
   134	/* Slightly enlarge Library bookmark without changing button */
   135	.library-icon {
   136	    transform: scale(1.2);
   137	}
   138	
   139	/* ==================================================
   140	   5. GLOBAL HEADER
   141	   ================================================== */
   142	
   143	.site-header {
   144	    display: flex;
   145	    align-items: center;
   146	    justify-content: space-between;
   147	    gap: 1rem;
   148	    height: var(--header-height);
   149	    padding: 0 0.5rem;
   150	    background: var(--color-surface);
   151	    border-bottom: 2px solid var(--color-ink);
   152	}
   153	
   154	.site-header__left {
   155	    display: flex;
   156	    align-items: center;
   157	    gap: var(--gap);
   158	}
   159	
   160	.logo {
   161	    display: grid;
   162	    place-items: center;
   163	    width: calc(var(--header-height) - 12px);
   164	    height: calc(var(--header-height) - 12px);
   165	    border: 1px solid var(--color-border);
   166	    border-radius: 50%;
   167	    background: var(--color-logo);
   168	    color: var(--color-ink);
   169	    margin-right: 0.25rem;
   170	}
   171	
   172	.main-nav ul {
   173	    display: flex;
   174	    gap: var(--gap);
   175	}
   176	
   177	.nav-btn {
   178	    display: grid;
   179	    place-items: center;
   180	    width: var(--control-size);
   181	    height: var(--control-size);
   182	    background: var(--color-surface);
   183	    border: 2px solid var(--color-border);
   184	    color: revert;
   185	    cursor: pointer;
   186	}
   187	
   188	.nav-btn--circle {
   189	    border: 0;
   190	    border-radius: 50%;
   191	    background: transparent;
   192	}
   193	
   194	.nav-btn--circle .icon {
   195	    width: 100%;
   196	    height: 100%;
   197	}
```
