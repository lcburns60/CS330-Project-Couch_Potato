/**
 * discoveryState.mjs
 *
 * Provides shared utilities for managing media discovery filter state.
 * Maintains a consistent filter contract between quick category
 * selections, the advanced filter menu, and media discovery requests.
 *
 * Handles filter normalization, category matching, request preparation,
 * draft validation, option merging, and result deduplication.
 *
 * These utilities operate independently of React components and do not
 * directly manage UI state or perform network requests.
 */

import { categoryFilters } from './mediaFilterCore.mjs';

// Categories that represent predefined filter configurations.
export const QUICK_CATEGORIES = [
    'Movies',
    'TV',
    'New & Popular',
    'Comedy',
    'Horror'
];

// Media types included in discovery by default.
export const DEFAULT_TYPES = ['movie', 'tv'];


/**
 * Converts a filter configuration into a compact representation.
 *
 * Removes default and empty values, eliminates duplicate selections,
 * sorts collections, and converts numeric filter values into numbers.
 *
 * @param {Object} [input={}] - Filter configuration to normalize.
 * @returns {Object} Normalized filter configuration.
 */
export function normalizeFilters(input = {}) {
    const result = {};

    // Retain media types only when they differ from the defaults.
    const types = [
        ...new Set(input.mediaTypes ?? DEFAULT_TYPES)
    ].sort();

    if (types.join(',') !== DEFAULT_TYPES.join(',')) {
        result.mediaTypes = types;
    }

    // Normalize filters that support multiple selections.
    for (const key of [
        'genreIds',
        'providerIds',
        'offerTypes'
    ]) {
        const values = [
            ...new Set(input[key] ?? [])
        ].sort();

        if (values.length) {
            result[key] = values;
        }
    }

    // Retain nonempty date, language, and certification filters.
    for (const key of [
        'fromDate',
        'toDate',
        'originalLanguage',
        'certification'
    ]) {
        if (input[key]) {
            result[key] = input[key];
        }
    }
    // Convert populated numeric filters into numbers.
    // Preserve zero as a valid filter value.
    for (const key of [
        'minRating',
        'maxRating',
        'minVotes',
        'minRuntime',
        'maxRuntime'
    ]) {
        if (
            input[key] !== undefined &&
            input[key] !== null &&
            input[key] !== ''
        ) {
            result[key] = Number(input[key]);
        }
    }
    // Normalize keywords, eliminate duplicate IDs, and retain names
    // for display in the filter menu.
    const keywords = [
        ...new Map(
            (input.keywords ?? []).map(k => [
                Number(k.id),
                {
                    id: Number(k.id),
                    name: String(k.name)
                }
            ])
        ).values()
    ].sort((a, b) => a.id - b.id);

    if (keywords.length) {
        result.keywords = keywords;
    }

    // Omit the default automatic sorting configuration.
    if (input.sort && input.sort !== 'auto') {
        result.sort = input.sort;
    }
    return result;
}


/**
 * Retrieves the normalized filter configuration for a quick category.
 *
 * Delegates preset generation to the media filtering core so category
 * selections and manually applied filters follow the same contract.
 *
 * @param {string} category - Quick category name.
 * @param {Date} [now=new Date()] - Reference date for time-dependent presets.
 * @returns {Object} Normalized category filter configuration.
 */
export function quickFilters(category, now = new Date()) {
    return normalizeFilters(categoryFilters(category, now));
}

/**
 * Identifies the quick category matching the current filter configuration.
 *
 * A preset is highlighted only when the complete filter configuration
 * matches. Search text is excluded from the comparison.
 *
 * @param {Object} filters - Current filter configuration.
 * @param {Date} [now=new Date()] - Reference date for time-dependent presets.
 * @returns {string|null} Matching category name, or null if none matches.
 */
export function activeQuickCategory(filters, now = new Date()) {
    const signature = JSON.stringify(
        normalizeFilters(filters)
    );

    return QUICK_CATEGORIES.find(category =>
        JSON.stringify(quickFilters(category, now)) === signature
    ) ?? null;
}


/**
 * Determines whether a filter configuration contains nondefault filters.
 *
 * Default media types, automatic sorting, and empty filter values
 * do not count as active filters.
 *
 * @param {Object} filters - Filter configuration to inspect.
 * @returns {boolean} True if at least one nondefault filter is active.
 */
export function hasFilters(filters) {
    return Object.keys(normalizeFilters(filters)).length !== 0;
}


/**
 * Converts UI filter state into media discovery request parameters.
 *
 * Replaces keyword objects with their numeric IDs.
 * Also removes leading and trailing whitespace from the search query.
 *
 * @param {Object} filters - Current filter configuration.
 * @param {string} [query=''] - Submitted search text.
 * @returns {Object} Normalized discovery request parameters.
 */
export function filtersForRequest(filters, query = '') {
    const { keywords, ...rest } = normalizeFilters(filters);

    return {
        ...rest,
        ...(keywords?.length
            ? { keywordIds: keywords.map(k => k.id) }
            : {}),
        query: query.trim()
    };
}


/**
 * Validates a draft filter configuration before it is applied.
 *
 * Checks media type selection, person-search compatibility, date ranges,
 * rating limits, runtime limits, age certifications, keyword IDs,
 * and minimum vote counts.
 *
 * Returns the first validation error encountered rather than collecting
 * every invalid field.
 *
 * @param {Object} filters - Draft filter configuration.
 * @param {string} [query=''] - Current submitted search query.
 * @returns {string} Validation error message, or an empty string if valid.
 */
export function validateDraft(filters, query = '') {
    const types = filters.mediaTypes ?? DEFAULT_TYPES;

    // At least one media type must be selected.
    if (!types.length) {
        return 'Select at least one media type.';
    }

    // Person-only searches require text and cannot use title-specific filters.
    if (
        types.includes('person') &&
        !types.some(type => type !== 'person')
    ) {
        const f = normalizeFilters(filters);

        if (!query.trim()) {
            return 'Enter search text to search for people.';
        }

        if (
            f.genreIds ||
            f.providerIds ||
            f.offerTypes ||
            f.fromDate ||
            f.toDate ||
            f.minRating !== undefined ||
            f.maxRating !== undefined ||
            f.minRuntime !== undefined ||
            f.maxRuntime !== undefined ||
            f.keywords ||
            f.certification ||
            f.minVotes !== undefined ||
            f.originalLanguage ||
            ['rating', 'newest'].includes(f.sort)
        ) {
            return 'People cannot be searched with title-specific filters. Clear those filters or select movies or TV.';
        }
    }

    // Validate the release or first-air date range.
    if (
        filters.fromDate &&
        filters.toDate &&
        filters.fromDate > filters.toDate
    ) {
        return 'The start date must be before the end date.';
    }

    const f = normalizeFilters(filters);

    // Validate individual rating limits.
    for (const rating of [f.minRating, f.maxRating]) {
        if (
            rating !== undefined &&
            (
                !Number.isFinite(rating) ||
                rating < 0 ||
                rating > 10
            )
        ) {
            return 'Rating must be between 0 and 10.';
        }
    }

    // Validate the relationship between minimum and maximum ratings.
    if (
        f.minRating !== undefined &&
        f.maxRating !== undefined &&
        f.minRating > f.maxRating
    ) {
        return 'Minimum rating cannot exceed maximum rating.';
    }

    // Runtime limits must be positive whole numbers of minutes.
    for (const runtime of [f.minRuntime, f.maxRuntime]) {
        if (
            runtime !== undefined &&
            (
                !Number.isSafeInteger(runtime) ||
                runtime < 1
            )
        ) {
            return 'Runtime must be a positive whole number of minutes.';
        }
    }

    // Validate the relationship between minimum and maximum runtimes.
    if (
        f.minRuntime !== undefined &&
        f.maxRuntime !== undefined &&
        f.minRuntime > f.maxRuntime
    ) {
        return 'Minimum runtime cannot exceed maximum runtime.';
    }

    // Certifications must use the expected format and correspond
    // to one of the selected media types.
    if (
        f.certification &&
        (
            !/^(movie|tv):[A-Z0-9-]+$/.test(f.certification) ||
            !types.includes(f.certification.split(':')[0])
        )
    ) {
        return 'Choose a certification that matches a selected media type.';
    }

    // Keyword IDs must be positive, safe integers.
    if (
        f.keywords?.some(k =>
            !Number.isSafeInteger(k.id) || k.id < 1
        )
    ) {
        return 'Invalid keyword selection.';
    }

    // Minimum vote count must be a nonnegative integer when supplied.
    if (
        filters.minVotes !== undefined &&
        filters.minVotes !== '' &&
        (
            !Number.isInteger(Number(filters.minVotes)) ||
            Number(filters.minVotes) < 0
        )
    ) {
        return 'Minimum votes must be a nonnegative integer.';
    }

    // An empty message indicates successful validation.
    return '';
}


/**
 * Combines movie and television filter options into a unified collection.
 *
 * Merges entries sharing the same identifier and records the media types
 * associated with each option. Retains the first encountered label and logo,
 * then sorts the combined collection alphabetically.
 *
 * Used to prepare genre and streaming provider choices for the discovery UI.
 *
 * @param {Object|null|undefined} options - Options grouped by media type.
 * @param {string} field - Collection name, such as 'genres' or 'providers'.
 * @param {string} idKey - Property containing the option identifier.
 * @param {string} labelKey - Property containing the display name.
 * @returns {Object[]} Alphabetically sorted options containing id,
 *     label, logo, and types properties.
 */
export function mergeOptions(options, field, idKey, labelKey) {
    const map = new Map();

    // Process options belonging to each supported default media type.
    for (const type of DEFAULT_TYPES) {
        for (const entry of options?.[type]?.[field] ?? []) {
            const id = entry[idKey];

            // Create a combined entry when an ID is first encountered.
            if (!map.has(id)) {
                map.set(id, {
                    id,
                    label: entry[labelKey],
                    logo: entry.logo_path,
                    types: []
                });
            }

            // Record the media type associated with this option.
            map.get(id).types.push(type);
        }
    }

    return [...map.values()].sort((a, b) =>
        a.label.localeCompare(b.label)
    );
}


/**
 * Appends new discovery results without introducing duplicate media entries.
 *
 * Uses a combination of media type and ID to distinguish movies,
 * television shows, and people that may share numeric TMDB identifiers.
 *
 * Preserves existing results and appends only previously unseen entries,
 * maintaining their original order. Neither input array is modified.
 *
 * @param {Object[]} previous - Previously accumulated discovery results.
 * @param {Object[]} next - Newly retrieved discovery results.
 * @returns {Object[]} Combined results without newly introduced duplicates.
 */
export function appendUnique(previous, next) {
    // Record identifiers belonging to previously loaded results.
    const seen = new Set(
        previous.map(item => `${item.media_type}:${item.id}`)
    );

    return [
        ...previous,
        ...next.filter(item => {
            const key = `${item.media_type}:${item.id}`;

            // Exclude entries already present in the accumulated results.
            if (seen.has(key)) {
                return false;
            }

            // Prevent duplicates within the newly retrieved results as well.
            seen.add(key);

            return true;
        })
    ];
}