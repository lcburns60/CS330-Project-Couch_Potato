/**
 * mediaFilter.js — Public frontend interface for media discovery and filtering.
 *
 * Connects the filtering logic in utils/mediaFilterCore.mjs to the backend TMDB
 * proxy through tmdbClient.js. This module is a facade: it exposes the public
 * filtering interface without duplicating the underlying implementation.
 *
 * Public API:
 *   filterMedia     - Discovers or filters media using the configured core.
 *   getFilterOptions - Retrieves available filter options.
 *   getMenuMetadata - Retrieves metadata for the filter menu.
 *   searchKeywords  - Searches for keyword options.
 *   categoryFilters - Exposes the core's category-filter definitions.
 *   filterSavedMedia - Exposes filtering for saved media.
 *
 * Parameter contracts, return values, filtering semantics, and errors are
 * defined by utils/mediaFilterCore.mjs. The re-exports preserve those contracts.
 */

import { tmdbRequest } from './tmdbClient.js';
import { createMediaFilter } from '../utils/mediaFilterCore.mjs';

// Inject the shared TMDB request function so the filtering core can use the
// application's backend proxy rather than making its own direct TMDB requests.
export const { filterMedia, getFilterOptions, getMenuMetadata, searchKeywords } = createMediaFilter(tmdbRequest);
// Re-export the core definitions directly without adding another wrapper.
export { categoryFilters, filterSavedMedia } from '../utils/mediaFilterCore.mjs';
