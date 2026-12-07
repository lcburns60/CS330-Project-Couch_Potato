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
    const region = 'US'; // Pricing and availability are US-only in this application.
    const { fromDate, toDate, minRating, maxRating, minVotes, originalLanguage, minRuntime, maxRuntime, certification } = options;
    const keywordIds = ids(options.keywordIds, 'keywordIds');
    const certificationType = certification?.split(':')[0];
    const certificationValue = certification?.split(':')[1];
    if (!mediaTypes.every(t => TYPES.includes(t))) throw new RangeError('Invalid media type');
    if (!Number.isInteger(page) || page < 1 || page > 500) throw new RangeError('Page must be 1–500');
    if (!offerTypes.every(t => OFFER_TYPES.includes(t))) throw new RangeError('Invalid offer type');
    if (!['relevance', 'popularity', 'rating', 'newest'].includes(sort)) throw new RangeError('Invalid sort');
    if (certification !== undefined && (!/^(movie|tv):[A-Z0-9-]+$/.test(certification) || !mediaTypes.includes(certificationType))) throw new RangeError('Certification must match a selected media type');
    for (const date of [fromDate, toDate]) {
        if (date !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || isoDate(new Date(date)) !== date)) throw new RangeError('Dates must be valid YYYY-MM-DD strings');
    }
    if (fromDate && toDate && fromDate > toDate) throw new RangeError('Invalid date range');
    for (const rating of [minRating, maxRating]) {
        if (rating !== undefined && (!Number.isFinite(rating) || rating < 0 || rating > 10)) throw new RangeError('Rating must be 0–10');
    }
    if (minRating !== undefined && maxRating !== undefined && minRating > maxRating) throw new RangeError('Invalid rating range');
    for (const runtime of [minRuntime, maxRuntime]) {
        if (runtime !== undefined && (!Number.isSafeInteger(runtime) || runtime < 1)) throw new RangeError('Runtime must be a positive integer in minutes');
    }
    if (minRuntime !== undefined && maxRuntime !== undefined && minRuntime > maxRuntime) throw new RangeError('Invalid runtime range');
    if (minVotes !== undefined && (!Number.isInteger(minVotes) || minVotes < 0)) throw new RangeError('Invalid minimum vote count');
    const availability = providerIds.length > 0 || offerTypes.length > 0;
    const titleFilters = keywordIds.length > 0 || !!certification || minRuntime !== undefined || maxRuntime !== undefined || maxRating !== undefined || genreIds.length > 0 || availability || !!fromDate || !!toDate || minRating !== undefined || minVotes !== undefined || !!originalLanguage || ['rating', 'newest'].includes(sort);
    return { query, mediaTypes, page, genreIds, providerIds, offerTypes, sort, region, fromDate, toDate, minRating, maxRating, minVotes, originalLanguage, minRuntime, maxRuntime, keywordIds, certificationType, certificationValue, availability, titleFilters, language: options.language ?? 'en-US' };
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
        'vote_average.gte': f.minRating, 'vote_average.lte': f.maxRating, 'vote_count.gte': f.minVotes,
        'with_runtime.gte': f.minRuntime, 'with_runtime.lte': f.maxRuntime,
        with_keywords: f.keywordIds.length ? f.keywordIds.join('|') : undefined,
        ...(type === 'movie' && f.certificationType === 'movie' ? {
            certification: f.certificationValue, certification_country: 'US', region: 'US'
        } : {}),
        with_original_language: f.originalLanguage
    }).filter(([, value]) => value !== undefined));
}

function matchesTitle(item, f) {
    const date = dateOf(item);
    return (!f.genreIds.length || f.genreIds.some(id => item.genre_ids?.includes(id))) &&
        (!f.fromDate || (date && date >= f.fromDate)) &&
        (!f.toDate || (date && date <= f.toDate)) &&
        (f.minRating === undefined || (typeof item.vote_average === 'number' && item.vote_average >= f.minRating)) &&
        (f.maxRating === undefined || (typeof item.vote_average === 'number' && item.vote_average <= f.maxRating)) &&
        (f.minVotes === undefined || (typeof item.vote_count === 'number' && item.vote_count >= f.minVotes)) &&
        (!f.originalLanguage || item.original_language === f.originalLanguage);
}

// Search results omit runtime, keywords, certifications and provider data.
// TV discovery also lacks certification filtering. Combine all required details
// into a single request per candidate, with at most four requests in flight.
function matchesAvailability(data, f) {
    const offers = data?.results?.US ?? {};
    const types = f.offerTypes.length ? f.offerTypes : OFFER_TYPES;
    return types.some(type => (offers[type] ?? []).some(p => !f.providerIds.length || f.providerIds.includes(p.provider_id)));
}

function matchesRuntime(data, type, f) {
    const runtimes = type === 'movie' ? [data.runtime] : (data.episode_run_time ?? []);
    // A TV show matches if at least one reported episode duration is in range.
    // Missing/zero runtime is unknown and cannot satisfy a runtime filter.
    return runtimes.some(n => Number.isFinite(n) && n > 0 &&
        (f.minRuntime === undefined || n >= f.minRuntime) &&
        (f.maxRuntime === undefined || n <= f.maxRuntime));
}

function matchesCertification(data, type, value) {
    if (type === 'movie') {
        return (data.release_dates?.results ?? []).some(region => region.iso_3166_1 === 'US' &&
            (region.release_dates ?? []).some(release => release.certification === value));
    }
    return (data.content_ratings?.results ?? []).some(r => r.iso_3166_1 === 'US' && r.rating === value);
}

async function filterDetails(items, f, request, signal) {
    const runtime = !!f.query && (f.minRuntime !== undefined || f.maxRuntime !== undefined);
    const keywords = !!f.query && f.keywordIds.length > 0;
    const certification = !!f.certificationValue && (!!f.query || f.certificationType === 'tv');
    const availability = !!f.query && f.availability;
    if (!runtime && !keywords && !certification && !availability) return items;
    const kept = new Array(items.length);
    let next = 0;
    // Stop scheduling new lookups on error, even if other workers are active.
    let failed = false;
    await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
        try {
            while (!failed && next < items.length) {
                signal?.throwIfAborted();
                const index = next++;
                const item = items[index];
                const type = item.media_type;
                if (!runtime && !keywords && !certification) {
                    const data = await request(`${type}/${item.id}/watch/providers`, {}, { signal });
                    if (matchesAvailability(data, f)) kept[index] = item;
                    continue;
                }
                const extras = [
                    ...(keywords ? ['keywords'] : []),
                    ...(certification ? [type === 'movie' ? 'release_dates' : 'content_ratings'] : []),
                    ...(availability ? ['watch/providers'] : [])
                ];
                const data = await request(`${type}/${item.id}`, {
                    ...(extras.length ? { append_to_response: extras.join(',') } : {})
                }, { signal });
                if (runtime && !matchesRuntime(data, type, f)) continue;
                if (keywords && !f.keywordIds.some(id => (data.keywords?.keywords ?? data.keywords?.results ?? []).some(k => k.id === id))) continue;
                if (certification && !matchesCertification(data, type, f.certificationValue)) continue;
                if (availability && !matchesAvailability(data['watch/providers'], f)) continue;
                kept[index] = item;
            }
        } catch (error) { failed = true; throw error; }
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

// Filter fully hydrated saved titles, not TMDB's global discovery results.
// Automatic/relevance preserves saved-list order. Explicit sorts apply globally.
export function filterSavedMedia(items, options = {}) {
    const f = normalize(options);
    const query = f.query.toLocaleLowerCase('en-US');
    const matches = items.filter(item => {
        const type = item.media_type;
        if (!TITLE_TYPES.includes(type) || !f.mediaTypes.includes(type)) return false;
        if (f.certificationType && type !== f.certificationType) return false;
        if (query && ![item.title, item.name, item.original_title, item.original_name]
            .some(name => typeof name === 'string' && name.toLocaleLowerCase('en-US').includes(query))) return false;
        const summary = { ...item, genre_ids: item.genre_ids ?? item.genres?.map(genre => genre.id) };
        if (!matchesTitle(summary, f)) return false;
        if ((f.minRuntime !== undefined || f.maxRuntime !== undefined) && !matchesRuntime(item, type, f)) return false;
        if (f.keywordIds.length && !f.keywordIds.some(id => (item.keywords?.keywords ?? item.keywords?.results ?? []).some(k => k.id === id))) return false;
        if (f.certificationValue && !matchesCertification(item, type, f.certificationValue)) return false;
        if (f.availability && !matchesAvailability(item['watch/providers'], f)) return false;
        return true;
    });
    return merge([matches], options.sort ?? 'relevance');
}

export function createMediaFilter(request) {
    async function filterMedia(options = {}, { signal } = {}) {
        const f = normalize(options);
        signal?.throwIfAborted();
        // Person search is opt-in, and people cannot satisfy title-only filters.
        const eligible = f.mediaTypes.filter(t => (!f.certificationType || t === f.certificationType) && (t !== 'person' || (f.query && !f.titleFilters)));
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
        results = await filterDetails(results, f, request, signal);
        const hasMore = Object.values(totalPagesByType).some(total => f.page < total);
        return { results, page: f.page, hasMore, nextPage: hasMore ? f.page + 1 : null, totalPagesByType };
    }

    // Keep lists separated by type: movie and TV genres are not identical.
    async function getFilterOptions({ language = 'en-US' } = {}, { signal } = {}) {
        const entries = await Promise.all(TITLE_TYPES.map(async type => {
            const [genres, providers] = await Promise.all([
                request(`genre/${type}/list`, { language }, { signal }),
                request(`watch/providers/${type}`, { language, watch_region: 'US' }, { signal })
            ]);
            return [type, { genres: genres.genres ?? [], providers: providers.results ?? [] }];
        }));
        return Object.fromEntries(entries);
    }
    // Metadata is loaded separately from the provider directory.
    async function getMenuMetadata({ signal } = {}) {
        const [languages, movie, tv] = await Promise.all([
            request('configuration/languages', {}, { signal }),
            request('certification/movie/list', {}, { signal }),
            request('certification/tv/list', {}, { signal })
        ]);
        return {
            languages: languages.filter(l => l.iso_639_1 && l.english_name).map(l => ({ id: l.iso_639_1, label: l.english_name })).sort((a, b) => a.label.localeCompare(b.label, 'en')),
            certifications: { movie: movie.certifications?.US ?? [], tv: tv.certifications?.US ?? [] }
        };
    }
    async function searchKeywords(query, page = 1, { signal } = {}) {
        query = query.trim();
        if (!query) return { results: [], total_pages: 0 };
        return request('search/keyword', { query, page }, { signal });
    }
    return { filterMedia, getFilterOptions, getMenuMetadata, searchKeywords };
}
