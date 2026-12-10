/**
 * mediaFilterCore.mjs
 *
 * Provides UI-independent filtering and discovery logic for movies, TV shows,
 * and text searches for people. Quick categories and manually selected filters
 * use the same request contract.
 *
 * Normalizes and validates filter options, builds TMDB discovery parameters,
 * applies local filters to search results, and retrieves missing title details
 * when necessary. Detail lookups run with at most four requests in flight.
 * Also supports filtering fully hydrated saved titles without network requests.
 *
 * Genres, watch providers, languages, certifications, and keywords are exposed
 * through separate menu-option methods. Availability and certifications use
 * the US region. The request function is injected to support testing and keep
 * transport concerns outside this module.
 *
 * Public interface:
 *   categoryFilters  - Builds quick-category filter presets.
 *   filterSavedMedia - Filters and sorts locally available saved titles.
 *   createMediaFilter - Creates discovery and filter-option API methods.
 */

const TYPES = ['movie', 'tv', 'person'];
const TITLE_TYPES = ['movie', 'tv'];
const OFFER_TYPES = ['flatrate', 'free', 'ads', 'rent', 'buy'];

// -----------------------------------------------------------------------------
// General helpers and category presets
// -----------------------------------------------------------------------------

/**
 * Retrieves the release or first-air date of a media item.
 * @param {Object} item - TMDB media record.
 * @returns {string} Date string, or an empty string when unavailable.
 */
const dateOf = item => item.release_date || item.first_air_date || '';

/**
 * Selects the appropriate TMDB discovery date parameter prefix.
 * @param {string} type - Media type ('movie' or 'tv').
 * @returns {string} Release-date or first-air-date parameter prefix.
 */
const dateKey = type => type === 'movie' ? 'primary_release_date' : 'first_air_date';

/**
 * Formats a date as a UTC calendar date.
 * @param {Date} date - Date to format.
 * @returns {string} Date in YYYY-MM-DD format.
 */
const isoDate = date => date.toISOString().slice(0, 10);

/**
 * Removes duplicate values while preserving insertion order.
 * @param {Iterable} values - Values to deduplicate.
 * @returns {Array} A new array of unique values.
 */
const unique = values => [...new Set(values)];

/**
 * Builds the filter preset associated with a quick category selection.
 * The New & Popular preset covers the previous 90 days through the reference
 * date (UTC). Horror is restricted to movies.
 *
 * @param {string|null|undefined} category - Selected category; empty means no preset.
 * @param {Date} [now=new Date()] - Reference date for time-dependent presets.
 * @returns {Object} Filter options for the selected category.
 * @throws {RangeError} If the category is unknown.
 */
export function categoryFilters(category, now = new Date()) {
    switch (category) {
        case 'Movies':
            return { mediaTypes: ['movie'] };
        case 'TV':
            return { mediaTypes: ['tv'] };
        case 'Comedy':
            return { genreIds: [35] };
        // TMDB has a movie Horror genre, but no equivalent TV genre.
        case 'Horror':
            return { mediaTypes: ['movie'], genreIds: [27] };
        case 'Streaming Services':
            return { offerTypes: ['flatrate'] };
        case 'New & Popular': {
            const from = new Date(now);
            from.setUTCDate(from.getUTCDate() - 90);

            return {
                fromDate: isoDate(from),
                toDate: isoDate(now),
                sort: 'popularity'
            };
        }
        case '':
        case null:
        case undefined:
            return {};
        default:
            throw new RangeError(`Unknown category: ${category}`);
    }
}

// -----------------------------------------------------------------------------
// Filter normalization and request construction
// -----------------------------------------------------------------------------

/**
 * Validates and deduplicates an array of numeric IDs, accepting values that
 * convert to positive safe integers.
 *
 * @param {Array} [values=[]] - IDs to normalize.
 * @param {string} name - Filter name used in the validation error.
 * @returns {number[]} Unique numeric IDs in insertion order.
 * @throws {TypeError} If values is not an array or contains an invalid ID.
 */
function ids(values = [], name) {
    if (
        !Array.isArray(values) ||
        values.some(v => !Number.isSafeInteger(Number(v)) || Number(v) <= 0)
    ) {
        throw new TypeError(`${name} must be an array of positive integer IDs`);
    }

    return unique(values.map(Number));
}

/**
 * Applies filter defaults, validates supplied values, and derives flags used
 * to select endpoints and determine whether detail lookups are necessary.
 *
 * Numeric rating, runtime, and vote limits must already be numbers. ID arrays
 * are converted to numeric IDs. Availability always uses the US region.
 *
 * @param {Object} options - Discovery or saved-media filter options.
 * @returns {Object} Normalized options, including availability, titleFilters,
 *     certificationType, and certificationValue.
 * @throws {TypeError} If an ID array is invalid.
 * @throws {RangeError} If a supported filter value or range is invalid.
 */
function normalize(options) {
    const query = (options.query ?? '').trim();
    const mediaTypes = unique(options.mediaTypes ?? TITLE_TYPES);
    const page = options.page ?? 1;
    const genreIds = ids(options.genreIds, 'genreIds');
    const providerIds = ids(options.providerIds, 'providerIds');
    const offerTypes = unique(options.offerTypes ?? []);
    const sort = options.sort ?? (query ? 'relevance' : 'popularity');
    const region = 'US'; // Pricing and availability are US-only in this application.

    const {
        fromDate,
        toDate,
        minRating,
        maxRating,
        minVotes,
        originalLanguage,
        minRuntime,
        maxRuntime,
        certification
    } = options;

    const keywordIds = ids(options.keywordIds, 'keywordIds');
    const certificationType = certification?.split(':')[0];
    const certificationValue = certification?.split(':')[1];

    // Validate supported media types, page numbers, offer types, and sort modes.
    if (!mediaTypes.every(t => TYPES.includes(t))) {
        throw new RangeError('Invalid media type');
    }

    if (!Number.isInteger(page) || page < 1 || page > 500) {
        throw new RangeError('Page must be 1–500');
    }

    if (!offerTypes.every(t => OFFER_TYPES.includes(t))) {
        throw new RangeError('Invalid offer type');
    }

    if (!['relevance', 'popularity', 'rating', 'newest'].includes(sort)) {
        throw new RangeError('Invalid sort');
    }

    // A certification must identify a selected title type and match the label format.
    if (
        certification !== undefined &&
        (
            !/^(movie|tv):[A-Z0-9-]+$/.test(certification) ||
            !mediaTypes.includes(certificationType)
        )
    ) {
        throw new RangeError('Certification must match a selected media type');
    }

    // Validate calendar dates, including dates that JavaScript would roll over.
    for (const date of [fromDate, toDate]) {
        if (
            date !== undefined &&
            (
                !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
                Number.isNaN(Date.parse(date)) ||
                isoDate(new Date(date)) !== date
            )
        ) {
            throw new RangeError('Dates must be valid YYYY-MM-DD strings');
        }
    }

    if (fromDate && toDate && fromDate > toDate) {
        throw new RangeError('Invalid date range');
    }

    // Validate rating bounds individually and as a range.
    for (const rating of [minRating, maxRating]) {
        if (
            rating !== undefined &&
            (!Number.isFinite(rating) || rating < 0 || rating > 10)
        ) {
            throw new RangeError('Rating must be 0–10');
        }
    }

    if (
        minRating !== undefined &&
        maxRating !== undefined &&
        minRating > maxRating
    ) {
        throw new RangeError('Invalid rating range');
    }

    // Runtime limits are positive whole numbers of minutes.
    for (const runtime of [minRuntime, maxRuntime]) {
        if (
            runtime !== undefined &&
            (!Number.isSafeInteger(runtime) || runtime < 1)
        ) {
            throw new RangeError('Runtime must be a positive integer in minutes');
        }
    }

    if (
        minRuntime !== undefined &&
        maxRuntime !== undefined &&
        minRuntime > maxRuntime
    ) {
        throw new RangeError('Invalid runtime range');
    }

    if (minVotes !== undefined && (!Number.isInteger(minVotes) || minVotes < 0)) {
        throw new RangeError('Invalid minimum vote count');
    }

    // Provider or monetization filters require availability data.
    const availability = providerIds.length > 0 || offerTypes.length > 0;

    // Person results cannot satisfy filters that require title-specific data.
    const titleFilters =
        keywordIds.length > 0 ||
        !!certification ||
        minRuntime !== undefined ||
        maxRuntime !== undefined ||
        maxRating !== undefined ||
        genreIds.length > 0 ||
        availability ||
        !!fromDate ||
        !!toDate ||
        minRating !== undefined ||
        minVotes !== undefined ||
        !!originalLanguage ||
        ['rating', 'newest'].includes(sort);

    return {
        query,
        mediaTypes,
        page,
        genreIds,
        providerIds,
        offerTypes,
        sort,
        region,
        fromDate,
        toDate,
        minRating,
        maxRating,
        minVotes,
        originalLanguage,
        minRuntime,
        maxRuntime,
        keywordIds,
        certificationType,
        certificationValue,
        availability,
        titleFilters,
        language: options.language ?? 'en-US'
    };
}

/**
 * Converts normalized filters into TMDB discovery query parameters.
 * Multi-selection filters use pipe-separated values; range bounds are sent
 * together. Undefined parameters are omitted. Movie certifications are sent
 * directly, whereas TV certifications require a local detail check.
 *
 * @param {string} type - Title type ('movie' or 'tv').
 * @param {Object} f - Normalized filter configuration.
 * @returns {Object} Query parameters for the discovery endpoint.
 */
function discoverParams(type, f) {
    const key = dateKey(type);
    const sorting = {
        rating: 'vote_average.desc',
        newest: `${key}.desc`,
        popularity: 'popularity.desc',
        relevance: 'popularity.desc'
    };

    return Object.fromEntries(
        Object.entries({
            page: f.page,
            language: f.language,
            include_adult: false,
            sort_by: sorting[f.sort],
            with_genres: f.genreIds.length ? f.genreIds.join('|') : undefined,
            with_watch_providers: f.providerIds.length ? f.providerIds.join('|') : undefined,
            with_watch_monetization_types: f.offerTypes.length ? f.offerTypes.join('|') : undefined,
            watch_region: f.availability ? f.region : undefined,
            [`${key}.gte`]: f.fromDate,
            [`${key}.lte`]: f.toDate,
            'vote_average.gte': f.minRating,
            'vote_average.lte': f.maxRating,
            'vote_count.gte': f.minVotes,
            'with_runtime.gte': f.minRuntime,
            'with_runtime.lte': f.maxRuntime,
            with_keywords: f.keywordIds.length ? f.keywordIds.join('|') : undefined,
            ...(type === 'movie' && f.certificationType === 'movie'
                ? {
                    certification: f.certificationValue,
                    certification_country: 'US',
                    region: 'US'
                }
                : {}),
            with_original_language: f.originalLanguage
        }).filter(([, value]) => value !== undefined)
    );
}

// -----------------------------------------------------------------------------
// Local matching helpers
// -----------------------------------------------------------------------------

/**
 * Checks title summary fields against normalized filters. Selected genres are
 * matched using OR; different filter criteria and range bounds must all pass.
 *
 * @param {Object} item - Title summary containing genre, date, rating, vote, and language data.
 * @param {Object} f - Normalized filter configuration.
 * @returns {boolean|string} True when all summary filters pass; otherwise false
 *     or an empty string when a required date is missing.
 */
function matchesTitle(item, f) {
    const date = dateOf(item);

    return (
        (!f.genreIds.length || f.genreIds.some(id => item.genre_ids?.includes(id))) &&
        (!f.fromDate || (date && date >= f.fromDate)) &&
        (!f.toDate || (date && date <= f.toDate)) &&
        (f.minRating === undefined || (
            typeof item.vote_average === 'number' && item.vote_average >= f.minRating
        )) &&
        (f.maxRating === undefined || (
            typeof item.vote_average === 'number' && item.vote_average <= f.maxRating
        )) &&
        (f.minVotes === undefined || (
            typeof item.vote_count === 'number' && item.vote_count >= f.minVotes
        )) &&
        (!f.originalLanguage || item.original_language === f.originalLanguage)
    );
}

/**
 * Checks whether a title has a US watch-provider offer satisfying both the
 * selected provider and monetization filters. Any selected value within each
 * group can match; an empty group imposes no additional selection restriction.
 *
 * @param {Object|null|undefined} data - TMDB watch-provider response.
 * @param {Object} f - Normalized filter configuration.
 * @returns {boolean} True when at least one matching offer exists.
 */
function matchesAvailability(data, f) {
    const offers = data?.results?.US ?? {};
    const types = f.offerTypes.length ? f.offerTypes : OFFER_TYPES;

    return types.some(type =>
        (offers[type] ?? []).some(p =>
            !f.providerIds.length || f.providerIds.includes(p.provider_id)
        )
    );
}

/**
 * Checks movie duration or reported TV episode durations against runtime bounds.
 * A TV show matches when at least one reported episode duration satisfies both
 * bounds. Missing or zero durations are unknown and cannot satisfy the filter.
 *
 * @param {Object} data - Hydrated title details.
 * @param {string} type - Title type ('movie' or 'tv').
 * @param {Object} f - Normalized filter configuration.
 * @returns {boolean} True when at least one known duration is in range.
 */
function matchesRuntime(data, type, f) {
    const runtimes = type === 'movie' ? [data.runtime] : (data.episode_run_time ?? []);

    return runtimes.some(n =>
        Number.isFinite(n) &&
        n > 0 &&
        (f.minRuntime === undefined || n >= f.minRuntime) &&
        (f.maxRuntime === undefined || n <= f.maxRuntime)
    );
}

/**
 * Checks for an exact US movie certification or TV content rating.
 *
 * @param {Object} data - Title details with release dates or content ratings.
 * @param {string} type - Title type ('movie' or 'tv').
 * @param {string} value - Requested certification label.
 * @returns {boolean} True when the requested US certification is found.
 */
function matchesCertification(data, type, value) {
    if (type === 'movie') {
        return (data.release_dates?.results ?? []).some(region =>
            region.iso_3166_1 === 'US' &&
            (region.release_dates ?? []).some(release => release.certification === value)
        );
    }

    return (data.content_ratings?.results ?? []).some(r =>
        r.iso_3166_1 === 'US' && r.rating === value
    );
}

// -----------------------------------------------------------------------------
// Detail retrieval and result merging
// -----------------------------------------------------------------------------

/**
 * Applies filters requiring detail data not supplied by the initial endpoint.
 * Search results require extra details for runtime, keywords, certifications,
 * and providers when those filters are active. TV discovery also requires
 * certification lookups.
 *
 * Combines required detail resources into one request per candidate where
 * possible, runs up to four lookups concurrently, and preserves input order.
 * Stops scheduling additional lookups after an error.
 *
 * @param {Object[]} items - Candidate media records.
 * @param {Object} f - Normalized filter configuration.
 * @param {Function} request - Injected asynchronous TMDB request function.
 * @param {AbortSignal} [signal] - Optional cancellation signal.
 * @returns {Promise<Object[]>} Candidates satisfying the required detail filters.
 * @throws {Error} If a request fails or cancellation is detected.
 */
async function filterDetails(items, f, request, signal) {
    const runtime = !!f.query && (f.minRuntime !== undefined || f.maxRuntime !== undefined);
    const keywords = !!f.query && f.keywordIds.length > 0;
    const certification = !!f.certificationValue && (!!f.query || f.certificationType === 'tv');
    const availability = !!f.query && f.availability;

    if (!runtime && !keywords && !certification && !availability) {
        return items;
    }

    // Store matches by their original index to preserve order across workers.
    const kept = new Array(items.length);
    let next = 0;

    // Stop scheduling new lookups on error, even if other workers are active.
    let failed = false;

    await Promise.all(
        Array.from({ length: Math.min(4, items.length) }, async () => {
            try {
                while (!failed && next < items.length) {
                    signal?.throwIfAborted();

                    const index = next++;
                    const item = items[index];
                    const type = item.media_type;

                    // Use the smaller provider endpoint when only availability is needed.
                    if (!runtime && !keywords && !certification) {
                        const data = await request(
                            `${type}/${item.id}/watch/providers`,
                            {},
                            { signal }
                        );

                        if (matchesAvailability(data, f)) kept[index] = item;
                        continue;
                    }

                    // Combine all required detail resources into one request.
                    const extras = [
                        ...(keywords ? ['keywords'] : []),
                        ...(certification
                            ? [type === 'movie' ? 'release_dates' : 'content_ratings']
                            : []),
                        ...(availability ? ['watch/providers'] : [])
                    ];

                    const data = await request(
                        `${type}/${item.id}`,
                        {
                            ...(extras.length ? { append_to_response: extras.join(',') } : {})
                        },
                        { signal }
                    );

                    // Reject a candidate as soon as one required criterion fails.
                    if (runtime && !matchesRuntime(data, type, f)) continue;

                    if (
                        keywords &&
                        !f.keywordIds.some(id =>
                            (data.keywords?.keywords ?? data.keywords?.results ?? [])
                                .some(k => k.id === id)
                        )
                    ) {
                        continue;
                    }

                    if (certification && !matchesCertification(data, type, f.certificationValue)) {
                        continue;
                    }

                    if (availability && !matchesAvailability(data['watch/providers'], f)) {
                        continue;
                    }

                    kept[index] = item;
                }
            } catch (error) {
                failed = true;
                throw error;
            }
        })
    );

    return kept.filter(Boolean);
}

/**
 * Interleaves result groups, removes duplicate media-type/ID combinations,
 * and applies the requested sort order to the combined results.
 * Relevance preserves the interleaved order; explicit sorts apply to the
 * supplied groups only, not to results from future pages.
 *
 * @param {Object[][]} groups - Arrays of results from individual endpoints.
 * @param {string} sort - Relevance, popularity, rating, or newest sort mode (lowercase).
 * @returns {Object[]} Combined, deduplicated, and optionally sorted media records.
 */
function merge(groups, sort) {
    // Interleave text results to retain each endpoint's relevance order.
    const items = [];
    const seen = new Set();

    for (let i = 0; i < Math.max(0, ...groups.map(g => g.length)); i++) {
        for (const group of groups) {
            const item = group[i];
            if (!item) continue;

            const key = `${item.media_type}:${item.id}`;

            if (!seen.has(key)) {
                seen.add(key);
                items.push(item);
            }
        }
    }

    if (sort === 'popularity') {
        items.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
    }

    if (sort === 'rating') {
        items.sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0));
    }

    if (sort === 'newest') {
        items.sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
    }

    return items;
}

// -----------------------------------------------------------------------------
// Saved-media filtering
// -----------------------------------------------------------------------------

/**
 * Filters fully hydrated saved titles locally rather than querying TMDB's global
 * discovery results. Text matching is case-insensitive across display and
 * original titles. All applicable title and detail criteria must pass.
 *
 * Automatic sorting (omitted sort) and relevance preserve saved-list order;
 * explicit sorting applies to the entire matching collection.
 *
 * @param {Object[]} items - Saved titles with the detail data needed by filters.
 * @param {Object} [options={}] - Filter, query, and sort options.
 * @returns {Object[]} Matching saved titles in the requested order.
 * @throws {TypeError|RangeError} If filter normalization fails.
 */
export function filterSavedMedia(items, options = {}) {
    const f = normalize(options);
    const query = f.query.toLocaleLowerCase('en-US');

    const matches = items.filter(item => {
        const type = item.media_type;

        if (!TITLE_TYPES.includes(type) || !f.mediaTypes.includes(type)) return false;
        if (f.certificationType && type !== f.certificationType) return false;

        // Check the text query against display and original names.
        if (
            query &&
            ![item.title, item.name, item.original_title, item.original_name].some(name =>
                typeof name === 'string' && name.toLocaleLowerCase('en-US').includes(query)
            )
        ) {
            return false;
        }

        // Hydrated detail records may expose genres as objects instead of IDs.
        const summary = {
            ...item,
            genre_ids: item.genre_ids ?? item.genres?.map(genre => genre.id)
        };

        if (!matchesTitle(summary, f)) return false;

        if (
            (f.minRuntime !== undefined || f.maxRuntime !== undefined) &&
            !matchesRuntime(item, type, f)
        ) {
            return false;
        }

        if (
            f.keywordIds.length &&
            !f.keywordIds.some(id =>
                (item.keywords?.keywords ?? item.keywords?.results ?? []).some(k => k.id === id)
            )
        ) {
            return false;
        }

        if (f.certificationValue && !matchesCertification(item, type, f.certificationValue)) {
            return false;
        }

        if (f.availability && !matchesAvailability(item['watch/providers'], f)) {
            return false;
        }

        return true;
    });

    return merge([matches], options.sort ?? 'relevance');
}

// -----------------------------------------------------------------------------
// Public discovery and filter-menu API
// -----------------------------------------------------------------------------

/**
 * Creates a media filtering API using an injected request function. The request
 * receives an endpoint path, query parameters, and an options object containing
 * an optional AbortSignal, and resolves to parsed response data.
 *
 * @param {Function} request - Async request(path, params, {signal}) implementation.
 * @returns {Object} API containing filterMedia, getFilterOptions, getMenuMetadata,
 *     and searchKeywords.
 */
export function createMediaFilter(request) {
    /**
     * Retrieves one page of matching media from the applicable TMDB endpoints.
     * Uses text search for nonempty queries and discovery otherwise. Applies
     * local summary and detail checks as needed, merges the endpoint results,
     * and retains per-type page limits so exhausted endpoints can be skipped.
     *
     * @param {Object} [options={}] - Filter, query, page, and pagination options.
     * @param {Object} [options.totalPagesByType] - Previously reported page limits by type.
     * @param {Object} [requestOptions={}] - Request controls.
     * @param {AbortSignal} [requestOptions.signal] - Optional cancellation signal.
     * @returns {Promise<Object>} Result page with results, page, hasMore,
     *     nextPage (null when exhausted), and totalPagesByType.
     * @throws {Error} If validation, a request, or cancellation fails the operation.
     */
    async function filterMedia(options = {}, { signal } = {}) {
        const f = normalize(options);
        signal?.throwIfAborted();

        // Person search is opt-in, and people cannot satisfy title-only filters.
        const eligible = f.mediaTypes.filter(t =>
            (!f.certificationType || t === f.certificationType) &&
            (t !== 'person' || (f.query && !f.titleFilters))
        );

        // Skip endpoints that have already reached their reported page limit.
        const previous = options.totalPagesByType ?? {};
        const active = eligible.filter(t =>
            previous[t] === undefined || f.page <= previous[t]
        );

        // Retrieve each active media type concurrently.
        const groups = await Promise.all(
            active.map(async type => {
                const path = f.query ? `search/${type}` : `discover/${type}`;
                const params = f.query
                    ? {
                        query: f.query,
                        page: f.page,
                        language: f.language,
                        include_adult: false
                    }
                    : discoverParams(type, f);

                const data = await request(path, params, { signal });
                let results = (data.results ?? []).map(item => ({ ...item, media_type: type }));

                // Text search endpoints do not apply the title summary filters.
                if (f.query && type !== 'person') {
                    results = results.filter(item => matchesTitle(item, f));
                }

                return {
                    type,
                    results,
                    totalPages: Math.min(500, data.total_pages ?? 0)
                };
            })
        );

        // Carry page limits forward for all eligible media types, including skipped ones.
        const totalPagesByType = Object.fromEntries(
            eligible.map(t => [t, previous[t] ?? 0])
        );

        for (const group of groups) {
            totalPagesByType[group.type] = group.totalPages;
        }

        let results = merge(
            groups.map(g => g.results),
            f.sort === 'relevance' && !f.query ? 'popularity' : f.sort
        );

        results = await filterDetails(results, f, request, signal);

        // A page may contain no matches after local filtering while more pages remain.
        const hasMore = Object.values(totalPagesByType).some(total => f.page < total);

        return {
            results,
            page: f.page,
            hasMore,
            nextPage: hasMore ? f.page + 1 : null,
            totalPagesByType
        };
    }

    /**
     * Retrieves movie and TV genre and US watch-provider choices. Keeps the
     * collections separated by media type because the available genres differ.
     *
     * @param {Object} [options={}] - Metadata retrieval options.
     * @param {string} [options.language='en-US'] - Requested metadata language.
     * @param {Object} [requestOptions={}] - Request controls.
     * @param {AbortSignal} [requestOptions.signal] - Optional cancellation signal.
     * @returns {Promise<Object>} Movie and TV entries, each with genres and providers arrays.
     * @throws {Error} If any metadata request fails.
     */
    async function getFilterOptions({ language = 'en-US' } = {}, { signal } = {}) {
        const entries = await Promise.all(
            TITLE_TYPES.map(async type => {
                const [genres, providers] = await Promise.all([
                    request(`genre/${type}/list`, { language }, { signal }),
                    request(`watch/providers/${type}`, { language, watch_region: 'US' }, { signal })
                ]);

                return [
                    type,
                    {
                        genres: genres.genres ?? [],
                        providers: providers.results ?? []
                    }
                ];
            })
        );

        return Object.fromEntries(entries);
    }

    /**
     * Retrieves filter-menu languages and US age certifications independently
     * of the genre and provider directory. Language labels use English names.
     *
     * @param {Object} [requestOptions={}] - Request controls.
     * @param {AbortSignal} [requestOptions.signal] - Optional cancellation signal.
     * @returns {Promise<Object>} Sorted language choices ({id, label}) and
     *     certifications grouped into movie and TV arrays.
     * @throws {Error} If any metadata request fails.
     */
    async function getMenuMetadata({ signal } = {}) {
        const [languages, movie, tv] = await Promise.all([
            request('configuration/languages', {}, { signal }),
            request('certification/movie/list', {}, { signal }),
            request('certification/tv/list', {}, { signal })
        ]);

        return {
            languages: languages
                .filter(l => l.iso_639_1 && l.english_name)
                .map(l => ({ id: l.iso_639_1, label: l.english_name }))
                .sort((a, b) => a.label.localeCompare(b.label, 'en')),
            certifications: {
                movie: movie.certifications?.US ?? [],
                tv: tv.certifications?.US ?? []
            }
        };
    }

    /**
     * Searches TMDB for keywords that can be selected in the filter menu.
     * Whitespace-only queries return an empty result without a network request.
     *
     * @param {string} query - Keyword search text.
     * @param {number} [page=1] - Requested keyword results page.
     * @param {Object} [requestOptions={}] - Request controls.
     * @param {AbortSignal} [requestOptions.signal] - Optional cancellation signal.
     * @returns {Promise<Object>} TMDB keyword search response, or an empty result.
     * @throws {Error} If the keyword search request fails.
     */
    async function searchKeywords(query, page = 1, { signal } = {}) {
        query = query.trim();

        if (!query) return { results: [], total_pages: 0 };

        return request('search/keyword', { query, page }, { signal });
    }

    return {
        filterMedia,
        getFilterOptions,
        getMenuMetadata,
        searchKeywords
    };
}
