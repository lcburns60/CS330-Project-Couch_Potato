// UI-independent filtering logic. The request function is injected for testing.
const TYPES = ['movie', 'tv', 'person'];
const TITLE_TYPES = ['movie', 'tv'];
const OFFER_TYPES = ['flatrate', 'free', 'ads', 'rent', 'buy'];
const dateOf = item => item.release_date || item.first_air_date || '';
const dateKey = type => type === 'movie' ? 'primary_release_date' : 'first_air_date';
const isoDate = date => date.toISOString().slice(0, 10);
const unique = values => [...new Set(values)];

// Each tab supplies a preset, rather than adding independent filtering logic.
export function categoryFilters(category, now = new Date()) {
    switch (category) {
        case 'Movies': return { mediaTypes: ['movie'] };
        case 'TV': return { mediaTypes: ['tv'] };
        case 'Comedy': return { genreIds: [35] };
        // TMDB has a movie Horror genre, but no equivalent TV genre.
        case 'Horror': return { mediaTypes: ['movie'], genreIds: [27] };
        case 'Streaming Services': return { offerTypes: ['flatrate'] };
        case 'New & Popular': {
            const from = new Date(now);
            from.setUTCDate(from.getUTCDate() - 90);
            return { fromDate: isoDate(from), toDate: isoDate(now), sort: 'popularity' };
        }
        case '': case null: case undefined: return {};
        default: throw new RangeError(`Unknown category: ${category}`);
    }
}

function ids(values = [], name) {
    if (!Array.isArray(values) || values.some(v => !Number.isSafeInteger(Number(v)) || Number(v) <= 0)) {
        throw new TypeError(`${name} must be an array of positive integer IDs`);
    }
    return unique(values.map(Number));
}

function normalize(options) {
    const query = (options.query ?? '').trim();
    const mediaTypes = unique(options.mediaTypes ?? TITLE_TYPES);
    const page = options.page ?? 1;
    const genreIds = ids(options.genreIds, 'genreIds');
    const providerIds = ids(options.providerIds, 'providerIds');
    const offerTypes = unique(options.offerTypes ?? []);
    const sort = options.sort ?? (query ? 'relevance' : 'popularity');
    const region = (options.region ?? 'US').toUpperCase();
    const { fromDate, toDate, minRating, minVotes, originalLanguage } = options;
    if (!mediaTypes.every(t => TYPES.includes(t))) throw new RangeError('Invalid media type');
    if (!Number.isInteger(page) || page < 1 || page > 500) throw new RangeError('Page must be 1–500');
    if (!offerTypes.every(t => OFFER_TYPES.includes(t))) throw new RangeError('Invalid offer type');
    if (!['relevance', 'popularity', 'rating', 'newest'].includes(sort)) throw new RangeError('Invalid sort');
    if (!/^[A-Z]{2}$/.test(region)) throw new RangeError('Invalid region');
    for (const date of [fromDate, toDate]) {
        if (date !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || isoDate(new Date(date)) !== date)) throw new RangeError('Dates must be valid YYYY-MM-DD strings');
    }
    if (fromDate && toDate && fromDate > toDate) throw new RangeError('Invalid date range');
    if (minRating !== undefined && (!Number.isFinite(minRating) || minRating < 0 || minRating > 10)) throw new RangeError('Rating must be 0–10');
    if (minVotes !== undefined && (!Number.isInteger(minVotes) || minVotes < 0)) throw new RangeError('Invalid minimum vote count');
    const availability = providerIds.length > 0 || offerTypes.length > 0;
    const titleFilters = genreIds.length > 0 || availability || !!fromDate || !!toDate || minRating !== undefined || minVotes !== undefined || !!originalLanguage || ['rating', 'newest'].includes(sort);
    return { query, mediaTypes, page, genreIds, providerIds, offerTypes, sort, region, fromDate, toDate, minRating, minVotes, originalLanguage, availability, titleFilters, language: options.language ?? 'en-US' };
}

function discoverParams(type, f) {
    const key = dateKey(type);
    const sorting = { rating: 'vote_average.desc', newest: `${key}.desc`, popularity: 'popularity.desc', relevance: 'popularity.desc' };
    return Object.fromEntries(Object.entries({
        page: f.page, language: f.language, include_adult: false,
        sort_by: sorting[f.sort],
        with_genres: f.genreIds.length ? f.genreIds.join('|') : undefined,
        with_watch_providers: f.providerIds.length ? f.providerIds.join('|') : undefined,
        with_watch_monetization_types: f.offerTypes.length ? f.offerTypes.join('|') : undefined,
        watch_region: f.availability ? f.region : undefined,
        [`${key}.gte`]: f.fromDate, [`${key}.lte`]: f.toDate,
        'vote_average.gte': f.minRating, 'vote_count.gte': f.minVotes,
        with_original_language: f.originalLanguage
    }).filter(([, value]) => value !== undefined));
}

function matchesTitle(item, f) {
    const date = dateOf(item);
    return (!f.genreIds.length || f.genreIds.some(id => item.genre_ids?.includes(id))) &&
        (!f.fromDate || (date && date >= f.fromDate)) &&
        (!f.toDate || (date && date <= f.toDate)) &&
        (f.minRating === undefined || (typeof item.vote_average === 'number' && item.vote_average >= f.minRating)) &&
        (f.minVotes === undefined || (typeof item.vote_count === 'number' && item.vote_count >= f.minVotes)) &&
        (!f.originalLanguage || item.original_language === f.originalLanguage);
}

// Search endpoints do not provide provider information. Only fetch it for
// matching candidates, at most four requests in flight per filter invocation.
async function filterAvailability(items, f, request, signal) {
    const kept = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
        while (next < items.length) {
            signal?.throwIfAborted();
            const index = next++;
            const item = items[index];
            const data = await request(`${item.media_type}/${item.id}/watch/providers`, {}, { signal });
            const offers = data.results?.[f.region] ?? {};
            const types = f.offerTypes.length ? f.offerTypes : OFFER_TYPES;
            if (types.some(type => (offers[type] ?? []).some(p => !f.providerIds.length || f.providerIds.includes(p.provider_id)))) kept[index] = item;
        }
    }));
    return kept.filter(Boolean);
}

function merge(groups, sort) {
    // Interleave text results to retain each endpoint's relevance order.
    const items = [];
    const seen = new Set();
    for (let i = 0; i < Math.max(0, ...groups.map(g => g.length)); i++) {
        for (const group of groups) {
            const item = group[i];
            if (!item) continue;
            const key = `${item.media_type}:${item.id}`;
            if (!seen.has(key)) { seen.add(key); items.push(item); }
        }
    }
    if (sort === 'popularity') items.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
    if (sort === 'rating') items.sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0));
    if (sort === 'newest') items.sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
    return items;
}

export function createMediaFilter(request) {
    async function filterMedia(options = {}, { signal } = {}) {
        const f = normalize(options);
        signal?.throwIfAborted();
        // Person search is opt-in, and people cannot satisfy title-only filters.
        const eligible = f.mediaTypes.filter(t => t !== 'person' || (f.query && !f.titleFilters));
        const previous = options.totalPagesByType ?? {};
        const active = eligible.filter(t => previous[t] === undefined || f.page <= previous[t]);
        const groups = await Promise.all(active.map(async type => {
            const path = f.query ? `search/${type}` : `discover/${type}`;
            const params = f.query ? { query: f.query, page: f.page, language: f.language, include_adult: false } : discoverParams(type, f);
            const data = await request(path, params, { signal });
            let results = (data.results ?? []).map(item => ({ ...item, media_type: type }));
            if (f.query && type !== 'person') results = results.filter(item => matchesTitle(item, f));
            return { type, results, totalPages: Math.min(500, data.total_pages ?? 0) };
        }));
        const totalPagesByType = Object.fromEntries(eligible.map(t => [t, previous[t] ?? 0]));
        for (const group of groups) totalPagesByType[group.type] = group.totalPages;
        let results = merge(groups.map(g => g.results), f.sort === 'relevance' && !f.query ? 'popularity' : f.sort);
        if (f.query && f.availability) results = await filterAvailability(results, f, request, signal);
        const hasMore = Object.values(totalPagesByType).some(total => f.page < total);
        return { results, page: f.page, hasMore, nextPage: hasMore ? f.page + 1 : null, totalPagesByType };
    }

    // Keep lists separated by type: movie and TV genres are not identical.
    async function getFilterOptions({ region = 'US', language = 'en-US' } = {}, { signal } = {}) {
        const entries = await Promise.all(TITLE_TYPES.map(async type => {
            const [genres, providers] = await Promise.all([
                request(`genre/${type}/list`, { language }, { signal }),
                request(`watch/providers/${type}`, { language, watch_region: region }, { signal })
            ]);
            return [type, { genres: genres.genres ?? [], providers: providers.results ?? [] }];
        }));
        return Object.fromEntries(entries);
    }
    return { filterMedia, getFilterOptions };
}
