import { beforeEach, test, expect, vi } from 'vitest';
// Router-level tests: the external API clients and pricing orchestration are
// separate units and must not run as a side effect of exercising a route.
vi.mock('../services/tmdbApi.js', () => ({
    tmdbRequest: vi.fn(),
    TmdbError: class TmdbError extends Error {
        constructor(status, message, retryAfter) { super(message); this.status = status; this.retryAfter = retryAfter; }
    }
}));
vi.mock('../services/titlePrices.js', () => ({ getTitlePrices: vi.fn() }));
import { http } from './helpers/backend.js';
import { tmdbRequest, TmdbError } from '../services/tmdbApi.js';
import { getTitlePrices } from '../services/titlePrices.js';

beforeEach(() => {
    tmdbRequest.mockReset();
    getTitlePrices.mockReset();
});
test('TMDB path without query forwards empty URLSearchParams', async () => {
    tmdbRequest.mockResolvedValueOnce({ id: 1 });
    const res = await http().get('/api/tmdb/movie/1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 1 });
    expect(tmdbRequest.mock.calls[0][0]).toBe('movie/1');
    expect([...tmdbRequest.mock.calls[0][1]]).toEqual([]);
});
test('TMDB forwards dotted keys and duplicate parameters for service validation', async () => {
    tmdbRequest.mockResolvedValueOnce({ results: [] });
    const res = await http().get('/api/tmdb/discover/movie?vote_average.gte=5&page=1&page=2');
    expect(res.status).toBe(200);
    expect([...tmdbRequest.mock.calls[0][1]]).toEqual([['vote_average.gte', '5'], ['page', '1'], ['page', '2']]);
});
test.each([
    [400, undefined, 'bad input'], [404, undefined, 'not found'], [429, 3, 'slow down'],
    [500, undefined, 'TMDB service is unavailable'], [502, undefined, 'upstream error'], [503, 1, 'queue full'], [504, undefined, 'timeout']
])('TMDB typed error %i maps status, message and retry header', async (status, retry, expected) => {
    tmdbRequest.mockRejectedValueOnce(new TmdbError(status, status === 500 ? 'secret' : expected, retry));
    const res = await http().get('/api/tmdb/movie/1');
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error: expected });
    expect(res.headers['retry-after']).toBe(retry ? String(retry) : undefined);
});
test('unexpected TMDB error is hidden', async () => {
    tmdbRequest.mockRejectedValueOnce(new Error('secret'));
    const res = await http().get('/api/tmdb/movie/1');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'TMDB service is unavailable' });
});
test('price route passes ID and media type in service argument order', async () => {
    const data = { providers: [] };
    getTitlePrices.mockResolvedValueOnce(data);
    const res = await http().get('/api/title-prices/movie/123');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(data);
    expect(getTitlePrices).toHaveBeenCalledWith('123', 'movie');
});
test.each([[new TypeError('invalid title'), 400, 'invalid title'], [new Error('private details'), 500, 'Unable to load title prices']])('price route maps %s to %i', async (error, status, message) => {
    getTitlePrices.mockRejectedValueOnce(error);
    const res = await http().get('/api/title-prices/movie/123');
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error: message });
});
