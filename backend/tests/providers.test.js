import { beforeEach, test, expect, vi } from 'vitest';
vi.mock('../services/tmdbApi.js', () => ({ tmdbRequest: vi.fn() }));
import { tmdbRequest } from '../services/tmdbApi.js';
import { getTmdbProviderIds } from '../services/tmdbProviders.js';

const categories = ['flatrate', 'rent', 'buy', 'free', 'ads'];
const provider = id => ({ provider_id: id, provider_name: `Provider ${id}`, logo_path: `/p${id}.png` });
beforeEach(() => vi.resetAllMocks());
test.each([undefined, null, 0, -1, 1.5, 'no', Number.MAX_SAFE_INTEGER + 1])('invalid ID %s never calls API', async id => {
    await expect(getTmdbProviderIds(id, 'movie')).rejects.toThrow(TypeError);
    expect(tmdbRequest).not.toHaveBeenCalled();
});
test.each(['tv', 'person', undefined])('unsupported internal mediaType %s', async type => {
    await expect(getTmdbProviderIds(1, type)).rejects.toThrow(TypeError);
    expect(tmdbRequest).not.toHaveBeenCalled();
});
test.each([['movie', 'movie'], ['show', 'tv']])('maps %s to %s endpoint', async (type, path) => {
    tmdbRequest.mockResolvedValueOnce({ results: { US: {} } });
    expect((await getTmdbProviderIds('12', type)).tmdbId).toBe(12);
    expect(tmdbRequest).toHaveBeenCalledWith(`${path}/12/watch/providers`);
});
test.each([undefined, null, {}, { results: {} }, { results: { GB: { flatrate: [provider(1)] } } }])('missing US results produce five empty categories', async data => {
    tmdbRequest.mockResolvedValueOnce(data);
    const result = await getTmdbProviderIds(1, 'movie');
    expect(result.providersByType).toEqual(Object.fromEntries(categories.map(c => [c, []])));
    expect(result.allProviderIds).toEqual([]);
    expect(result.tmdbLink).toBeNull();
});
// Nested loop method from the lecture: first vary the inner provider count,
// holding other categories empty; then populate 0..5 outer categories.
// Outer loop always traverses the five constant categories; only populated
// categories are controllable. Inner arrays have no explicit size cap.
test.each([0, 1, 2, 8])('inner loop executes %i provider records', async count => {
    const providers = Array.from({ length: count }, (_, i) => provider(i + 1));
    tmdbRequest.mockResolvedValueOnce({ results: { US: { flatrate: providers } } });
    const result = await getTmdbProviderIds(1, 'movie');
    expect(result.providersByType.flatrate).toEqual(providers.map(p => p.provider_id));
    expect(result.allProviderIds).toEqual(providers.map(p => p.provider_id));
    expect(Object.keys(result.providerDetailsById)).toHaveLength(count);
    for (const category of categories.slice(1)) expect(result.providersByType[category]).toEqual([]);
});
test.each([0, 1, 2, 3, 4, 5])('%i populated outer categories with typical inner counts', async count => {
    const us = Object.fromEntries(categories.slice(0, count).map((c, i) => [c, [provider(i + 1), provider(100)]]));
    tmdbRequest.mockResolvedValueOnce({ results: { US: us } });
    const result = await getTmdbProviderIds(1, 'movie');
    expect(result.allProviderIds).toEqual(count ? [1, 100, ...Array.from({ length: count - 1 }, (_, i) => i + 2)] : []);
    categories.forEach((c, i) => expect(result.providersByType[c]).toEqual(i < count ? [i + 1, 100] : []));
});
test('invalid IDs skipped; duplicates deduplicated and later details fill gaps without overwriting', async () => {
    tmdbRequest.mockResolvedValueOnce({ results: { US: {
        link: 'https://example.test/watch',
        flatrate: [null, {}, provider(0), provider(-1), provider(1.5), provider(Number.MAX_SAFE_INTEGER + 1), { provider_id: '1' }, { provider_id: 1 }],
        rent: [provider(1), provider(2)], buy: [{ provider_id: 1, provider_name: 'different', logo_path: '/different' }],
        free: [{ provider_id: 3 }]
    } } });
    const result = await getTmdbProviderIds(1, 'movie');
    expect(result.providersByType.flatrate).toEqual([1]);
    expect(result.allProviderIds).toEqual([1, 2, 3]);
    expect(result.providerDetailsById[1]).toEqual({ providerName: 'Provider 1', logoPath: '/p1.png' });
    expect(result.providerDetailsById[3]).toEqual({ providerName: null, logoPath: null });
    expect(result.tmdbLink).toBe('https://example.test/watch');
});
test('upstream API failure is propagated unchanged', async () => {
    const err = new Error('unavailable');
    tmdbRequest.mockRejectedValueOnce(err);
    await expect(getTmdbProviderIds(1, 'movie')).rejects.toBe(err);
});
