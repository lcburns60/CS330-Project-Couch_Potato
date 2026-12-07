import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createMediaFilter, categoryFilters } from '../src/utils/mediaFilterCore.mjs';

const response = (results, total_pages = 1) => ({ results, total_pages });
function mock(handler) {
    const calls = [];
    const filter = createMediaFilter(async (path, params, options) => {
        calls.push({ path, params, options });
        return handler(path, params, options);
    });
    return { ...filter, calls };
}

test('default discovery uses movie and TV, preserves overlapping IDs', async () => {
    const { filterMedia, calls } = mock(() => response([{ id: 1, popularity: 10 }]));
    const result = await filterMedia();
    assert.deepEqual(calls.map(c => c.path), ['discover/movie', 'discover/tv']);
    assert.deepEqual(result.results.map(x => x.media_type), ['movie', 'tv']);
    assert.equal(result.hasMore, false);
});

test('category presets build TMDB filters with media-specific dates', async () => {
    const { filterMedia, calls } = mock(() => response([]));
    await filterMedia({ ...categoryFilters('New & Popular', new Date('2026-12-06T00:00:00Z')), minRating: 7, minVotes: 100 });
    assert.equal(calls[0].params['primary_release_date.gte'], '2026-09-07');
    assert.equal(calls[1].params['first_air_date.lte'], '2026-12-06');
    assert.equal(calls[1].params['vote_average.gte'], 7);
    assert.equal(calls[0].params['vote_count.gte'], 100);
    assert.deepEqual(categoryFilters('Horror'), { mediaTypes: ['movie'], genreIds: [27] });
});

test('text search uses title endpoints and filters genres and ratings locally', async () => {
    const { filterMedia, calls } = mock(() => response([
        { id: 1, genre_ids: [35], vote_average: 8 },
        { id: 2, genre_ids: [27], vote_average: 9 },
        { id: 3, genre_ids: [35], vote_average: 4 }
    ], 3));
    const result = await filterMedia({ query: ' test ', genreIds: [35], minRating: 7 });
    assert.deepEqual(calls.map(c => c.path), ['search/movie', 'search/tv']);
    assert.equal(calls[0].params.query, 'test');
    assert.equal(calls[0].params.with_genres, undefined);
    assert.deepEqual(result.results.map(x => x.id), [1, 1]);
    assert.equal(result.nextPage, 2);
});

test('person results require explicit opt-in and text without title-only filters', async () => {
    const { filterMedia, calls } = mock(() => response([{ id: 7 }]));
    await filterMedia({ query: 'name', mediaTypes: ['movie', 'person'] });
    assert.deepEqual(calls.map(c => c.path), ['search/movie', 'search/person']);
    calls.length = 0;
    await filterMedia({ query: 'name', mediaTypes: ['movie', 'person'], minRating: 5 });
    assert.deepEqual(calls.map(c => c.path), ['search/movie']);
});

test('availability discovery uses region and provider IDs', async () => {
    const { filterMedia, calls } = mock(() => response([]));
    await filterMedia({ ...categoryFilters('Streaming Services'), providerIds: [8, 9] });
    assert.equal(calls[0].params.with_watch_providers, '8|9');
    assert.equal(calls[0].params.with_watch_monetization_types, 'flatrate');
    assert.equal(calls[0].params.watch_region, 'US');
});

test('text search availability checks region, provider and offer type together', async () => {
    const { filterMedia, calls } = mock(path => {
        if (path === 'search/movie') return response([{ id: 1 }, { id: 2 }, { id: 3 }]);
        if (path.includes('/1/')) return { results: { US: { flatrate: [{ provider_id: 8 }] } } };
        if (path.includes('/2/')) return { results: { US: { rent: [{ provider_id: 8 }], flatrate: [{ provider_id: 9 }] } } };
        return { results: { GB: { flatrate: [{ provider_id: 8 }] } } };
    });
    const result = await filterMedia({ query: 'test', mediaTypes: ['movie'], providerIds: [8], offerTypes: ['flatrate'] });
    assert.deepEqual(result.results.map(x => x.id), [1]);
    assert.equal(calls.length, 4);
});

test('next page skips exhausted endpoint even if a filtered page was empty', async () => {
    const { filterMedia, calls } = mock(path => response([{ id: 1, genre_ids: [] }], path.endsWith('/movie') ? 1 : 3));
    const initial = await filterMedia({ query: 'test', genreIds: [35] });
    assert.equal(initial.results.length, 0);
    assert.equal(initial.hasMore, true);
    calls.length = 0;
    await filterMedia({ query: 'test', genreIds: [35], page: initial.nextPage, totalPagesByType: initial.totalPagesByType });
    assert.deepEqual(calls.map(c => c.path), ['search/tv']);
});

test('loads independent movie and TV filter menu options', async () => {
    const { getFilterOptions, calls } = mock(path => path.startsWith('genre') ? { genres: [{ id: 35 }] } : { results: [{ provider_id: 8 }] });
    const result = await getFilterOptions({ region: 'GB' });
    assert.deepEqual(result.tv.providers, [{ provider_id: 8 }]);
    assert.equal(calls.length, 4);
    assert.equal(calls.find(c => c.path === 'watch/providers/movie').params.watch_region, 'US');
});

test('invalid values reject without requests and cancellation is propagated', async () => {
    const { filterMedia, calls } = mock(() => response([]));
    await assert.rejects(filterMedia({ fromDate: '2026-02-30' }), RangeError);
    await assert.rejects(filterMedia({ page: 0 }), RangeError);
    assert.equal(calls.length, 0);
    const controller = new AbortController();
    await filterMedia({}, { signal: controller.signal });
    assert.equal(calls[0].options.signal, controller.signal);
    controller.abort();
    await assert.rejects(filterMedia({}, { signal: controller.signal }), { name: 'AbortError' });
});

test('API errors are not mistaken for empty results', async () => {
    const { filterMedia } = mock(() => { throw new Error('HTTP 429'); });
    await assert.rejects(filterMedia(), /429/);
});

test('new discovery filters use TMDB parameters and force US', async () => {
    const { filterMedia, calls } = mock(() => response([]));
    await filterMedia({ maxRating: 8, minRuntime: 30, maxRuntime: 100, keywordIds: [12, 34], region: 'GB', offerTypes: ['free'], originalLanguage: 'ja' });
    for (const call of calls) {
        assert.equal(call.params['vote_average.lte'], 8);
        assert.equal(call.params['with_runtime.gte'], 30);
        assert.equal(call.params['with_runtime.lte'], 100);
        assert.equal(call.params.with_keywords, '12|34');
        assert.equal(call.params.with_original_language, 'ja');
        assert.equal(call.params.watch_region, 'US');
    }
    assert.equal(calls.length, 2);
});
test('movie certification is delegated to US movie discovery', async () => {
    const { filterMedia, calls } = mock(() => response([]));
    await filterMedia({ certification: 'movie:PG-13' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, 'discover/movie');
    assert.equal(calls[0].params.certification, 'PG-13');
    assert.equal(calls[0].params.certification_country, 'US');
    assert.equal(calls[0].params.region, 'US');
});
test('TV certification uses local details even without text', async () => {
    const { filterMedia, calls } = mock(path => path === 'discover/tv' ? response([{ id: 1 }, { id: 2 }]) : { content_ratings: { results: [{ iso_3166_1: path.endsWith('/1') ? 'US' : 'GB', rating: 'TV-PG' }] } });
    const data = await filterMedia({ certification: 'tv:TV-PG' });
    assert.deepEqual(data.results.map(x => x.id), [1]);
    assert.equal(calls[0].params.certification, undefined);
    assert.equal(calls[1].params.append_to_response, 'content_ratings');
});
test('text search applies rating first then combines all remaining detail checks', async () => {
    const { filterMedia, calls } = mock(path => {
        if (path === 'search/movie') return response([{ id: 1, vote_average: 6 }, { id: 2, vote_average: 9 }, { id: 3, vote_average: 6 }, { id: 4, vote_average: 6 }, { id: 5, vote_average: 6 }, { id: 6, vote_average: 6 }]);
        const id = Number(path.split('/')[1]);
        return { runtime: id === 3 ? 0 : 90, keywords: { keywords: [{ id: id === 4 ? 9 : 7 }] }, release_dates: { results: [{ iso_3166_1: id === 5 ? 'GB' : 'US', release_dates: [{ certification: 'PG' }] }] }, 'watch/providers': { results: { US: { free: [{ provider_id: id === 6 ? 9 : 8 }] } } } };
    });
    const data = await filterMedia({ query: 'test', certification: 'movie:PG', maxRating: 8, minRuntime: 80, maxRuntime: 100, keywordIds: [7, 8], providerIds: [8], offerTypes: ['free'] });
    assert.deepEqual(data.results.map(x => x.id), [1]);
    assert.equal(calls.length, 6);
    assert.ok(calls.slice(1).every(c => c.params.append_to_response === 'keywords,release_dates,watch/providers'));
    assert.ok(!calls.some(c => c.path === 'movie/2'));
});
test('TV runtime uses a reported episode duration within both bounds and ignores missing metadata', async () => {
    const { filterMedia } = mock(path => {
        if (path === 'search/tv') return response([{ id: 1 }, { id: 2 }, { id: 3 }]);
        return { episode_run_time: path.endsWith('/1') ? [10, 40] : path.endsWith('/2') ? [10, 90] : [] };
    });
    const result = await filterMedia({ query: 'test', mediaTypes: ['tv'], minRuntime: 20, maxRuntime: 60 });
    assert.deepEqual(result.results.map(x => x.id), [1]);
});
test('detail pool never exceeds four requests even with several filters', async () => {
    let active = 0, peak = 0;
    const { filterMedia } = mock(async path => {
        if (path.startsWith('search/')) return response(Array.from({length: 10}, (_, i) => ({ id: i + 1 })));
        active++; peak = Math.max(peak, active);
        await new Promise(resolve => setTimeout(resolve, 2));
        active--;
        return { runtime: 90, keywords: { keywords: [{ id: 1 }] } };
    });
    const result = await filterMedia({query: 'test', mediaTypes: ['movie'], minRuntime: 80, keywordIds: [1]});
    assert.equal(result.results.length, 10);
    assert.equal(peak, 4);
});
test('new invalid ranges fail before API calls; title-only filters exclude people', async () => {
    const { filterMedia, calls } = mock(() => response([]));
    await assert.rejects(filterMedia({ minRating: 8, maxRating: 5 }), RangeError);
    await assert.rejects(filterMedia({ minRuntime: 100, maxRuntime: 20 }), RangeError);
    await assert.rejects(filterMedia({ maxRuntime: 0 }), RangeError);
    await assert.rejects(filterMedia({ certification: 'movie:PG', mediaTypes: ['tv'] }), RangeError);
    assert.equal(calls.length, 0);
    await filterMedia({ query: 'bob', mediaTypes: ['person', 'movie'], maxRating: 8 });
    assert.deepEqual(calls.map(c => c.path), ['search/movie']);
});
test('metadata uses English names and US certifications; keyword search uses name and page', async () => {
    const { getMenuMetadata, searchKeywords, calls } = mock(path => path === 'configuration/languages' ? [{ iso_639_1: 'ja', english_name: 'Japanese', name: '日本語' }, { iso_639_1: 'en', english_name: 'English' }] : path === 'search/keyword' ? response([{ id: 7, name: 'time travel' }]) : { certifications: { US: [{ certification: 'PG' }], GB: [{ certification: '12' }] } });
    const data = await getMenuMetadata();
    assert.deepEqual(data.languages, [{ id: 'en', label: 'English' }, { id: 'ja', label: 'Japanese' }]);
    assert.deepEqual(data.certifications.movie, [{ certification: 'PG' }]);
    await searchKeywords(' time travel ', 2);
    assert.deepEqual(calls.at(-1).params, { query: 'time travel', page: 2 });
});
