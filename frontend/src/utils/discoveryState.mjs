// UI state helpers. Keep quick selections and the menu on the same contract.
import { categoryFilters } from './mediaFilterCore.mjs';

export const QUICK_CATEGORIES = ['Movies', 'TV', 'New & Popular', 'Comedy', 'Horror'];
export const DEFAULT_TYPES = ['movie', 'tv'];

export function normalizeFilters(input = {}) {
    const result = {};
    const types = [...new Set(input.mediaTypes ?? DEFAULT_TYPES)].sort();
    if (types.join(',') !== DEFAULT_TYPES.join(',')) result.mediaTypes = types;
    for (const key of ['genreIds', 'providerIds', 'offerTypes']) {
        const values = [...new Set(input[key] ?? [])].sort();
        if (values.length) result[key] = values;
    }
    for (const key of ['fromDate', 'toDate', 'originalLanguage', 'certification']) {
        if (input[key]) result[key] = input[key];
    }
    for (const key of ['minRating', 'maxRating', 'minVotes', 'minRuntime', 'maxRuntime']) {
        if (input[key] !== undefined && input[key] !== null && input[key] !== '') {
            result[key] = Number(input[key]);
        }
    }
    // Discard legacy region settings restored from sessionStorage.
    const keywords = [...new Map((input.keywords ?? []).map(k => [Number(k.id), { id: Number(k.id), name: String(k.name) }])).values()].sort((a, b) => a.id - b.id);
    if (keywords.length) result.keywords = keywords;
    if (input.sort && input.sort !== 'auto') result.sort = input.sort;
    return result;
}

export function quickFilters(category, now = new Date()) {
    return normalizeFilters(categoryFilters(category, now));
}

// A preset is highlighted only when the complete filter configuration matches.
// Search text is orthogonal and deliberately excluded from this comparison.
export function activeQuickCategory(filters, now = new Date()) {
    const signature = JSON.stringify(normalizeFilters(filters));
    return QUICK_CATEGORIES.find(category => JSON.stringify(quickFilters(category, now)) === signature) ?? null;
}

export function hasFilters(filters) {
    return Object.keys(normalizeFilters(filters)).length !== 0;
}

export function filtersForRequest(filters, query = '') {
    const { keywords, ...rest } = normalizeFilters(filters);
    return { ...rest, ...(keywords?.length ? { keywordIds: keywords.map(k => k.id) } : {}), query: query.trim() };
}

export function validateDraft(filters, query = '') {
    const types = filters.mediaTypes ?? DEFAULT_TYPES;
    if (!types.length) return 'Select at least one media type.';
    if (types.includes('person') && !types.some(type => type !== 'person')) {
        const f = normalizeFilters(filters);
        if (!query.trim()) return 'Enter search text to search for people.';
        if (f.genreIds || f.providerIds || f.offerTypes || f.fromDate || f.toDate || f.minRating !== undefined || f.maxRating !== undefined || f.minRuntime !== undefined || f.maxRuntime !== undefined || f.keywords || f.certification || f.minVotes !== undefined || f.originalLanguage || ['rating', 'newest'].includes(f.sort)) {
            return 'People cannot be searched with title-specific filters. Clear those filters or select movies or TV.';
        }
    }
    if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate) return 'The start date must be before the end date.';
    const f = normalizeFilters(filters);
    for (const rating of [f.minRating, f.maxRating]) {
        if (rating !== undefined && (!Number.isFinite(rating) || rating < 0 || rating > 10)) return 'Rating must be between 0 and 10.';
    }
    if (f.minRating !== undefined && f.maxRating !== undefined && f.minRating > f.maxRating) return 'Minimum rating cannot exceed maximum rating.';
    for (const runtime of [f.minRuntime, f.maxRuntime]) {
        if (runtime !== undefined && (!Number.isSafeInteger(runtime) || runtime < 1)) return 'Runtime must be a positive whole number of minutes.';
    }
    if (f.minRuntime !== undefined && f.maxRuntime !== undefined && f.minRuntime > f.maxRuntime) return 'Minimum runtime cannot exceed maximum runtime.';
    if (f.certification && (!/^(movie|tv):[A-Z0-9-]+$/.test(f.certification) || !types.includes(f.certification.split(':')[0]))) return 'Choose a certification that matches a selected media type.';
    if (f.keywords?.some(k => !Number.isSafeInteger(k.id) || k.id < 1)) return 'Invalid keyword selection.';
    if (filters.minVotes !== undefined && filters.minVotes !== '' && (!Number.isInteger(Number(filters.minVotes)) || Number(filters.minVotes) < 0)) return 'Minimum votes must be a nonnegative integer.';
    return '';
}

export function mergeOptions(options, field, idKey, labelKey) {
    const map = new Map();
    for (const type of DEFAULT_TYPES) {
        for (const entry of options?.[type]?.[field] ?? []) {
            const id = entry[idKey];
            if (!map.has(id)) map.set(id, { id, label: entry[labelKey], logo: entry.logo_path, types: [] });
            map.get(id).types.push(type);
        }
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function appendUnique(previous, next) {
    const seen = new Set(previous.map(item => `${item.media_type}:${item.id}`));
    return [...previous, ...next.filter(item => {
        const key = `${item.media_type}:${item.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    })];
}
