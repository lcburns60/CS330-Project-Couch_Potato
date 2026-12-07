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
    assert.equal(calls.find(c => c.path === 'watch/providers/movie').params.watch_region, 'GB');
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
