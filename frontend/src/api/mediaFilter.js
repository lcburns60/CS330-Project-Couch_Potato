import { tmdbRequest } from './tmdbClient.js';
import { createMediaFilter } from '../utils/mediaFilterCore.mjs';

// Public interface for Home, Search, and the future filter menu.
export const { filterMedia, getFilterOptions, getMenuMetadata, searchKeywords } = createMediaFilter(tmdbRequest);
export { categoryFilters, filterSavedMedia } from '../utils/mediaFilterCore.mjs';
