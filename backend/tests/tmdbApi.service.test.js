import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// Do not load .env or require real API credentials. Use a deterministic clock
// for the scheduler: advancing Vitest's fake Date also advances performance.now.
vi.mock('../config/env.js', () => ({}));
vi.mock('node:perf_hooks', () => ({ performance: { now: () => Date.now() - 1_800_000_000_000 } }));

let tmdbRequest;
let TmdbError;
let fetchMock;
let timeout;
const START = 1_800_000_000_000;
const success = (data = { results: [] }) => ({ ok: true, status: 200, json: async () => data });
const failure = (status, retry = null, withBody = true) => ({
    ok: false, status, headers: new Headers(retry === null ? {} : { 'Retry-After': retry }),
    body: withBody ? { cancel: vi.fn().mockResolvedValue(undefined) } : null
});
// Hold a request open until the test explicitly resolves/rejects it.
function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
// Attach a rejection handler immediately, before advancing the fake clock.
// Otherwise a deliberately rejected queued request could be unhandled.
const outcome = promise => promise.then(value => ({ value }), error => ({ error }));

beforeEach(async () => {
    vi.resetModules(); // Each test starts with a new queue and no pausedUntil.
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(START);
    vi.stubEnv('TMDB_READ_ACCESS_TOKEN', 'fake-token');
    fetchMock = vi.fn().mockImplementation(async () => success());
    vi.stubGlobal('fetch', fetchMock);
    // Test the timeout configuration and simulate timeout errors separately;
    // no real 15-second timer is needed for these unit tests.
    timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal);
    ({ tmdbRequest, TmdbError } = await import('../services/tmdbApi.js'));
});
afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('TMDB endpoint allowlist and query validation', () => {
    // One representative from every rule, including the LAST rule. This
    // exercises the rule search at its first, intermediate and final entries.
    test.each([
        'movie/popular', 'tv/on_the_air', 'trending/person/week', 'search/movie',
        'search/tv', 'search/multi', 'search/keyword', 'discover/movie', 'discover/tv',
        'movie/1', 'tv/1', 'movie/1/watch/providers', 'tv/1/credits', 'movie/1/images',
        'tv/1/videos', 'movie/1/reviews', 'movie/1/release_dates', 'tv/1/content_ratings',
        'genre/movie/list', 'watch/providers/tv', 'watch/providers/regions',
        'certification/movie/list', 'configuration/timezones'
    ])('permits %s', async path => {
        const params = path.startsWith('search/') ? { query: 'a title' } : {};
        await expect(tmdbRequest(path, params)).resolves.toEqual({ results: [] });
        expect(fetchMock.mock.calls[0][0].pathname).toBe(`/3/${path}`);
    });
    test.each([null, 12, 'https://evil.example', '../movie/1', 'movie/1?x=1', 'Movie/1', 'movie/%31'])('rejects malformed endpoint %j before fetch', async path => {
        await expect(tmdbRequest(path)).rejects.toMatchObject({ status: 400, message: 'Invalid TMDB endpoint' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
    test.each(['', 'account/1', 'movie/0', 'movie/01', 'movie/12345678901', 'tv/1/release_dates', 'movie/1/content_ratings'])('rejects unsupported endpoint %s', async path => {
        await expect(tmdbRequest(path)).rejects.toMatchObject({ status: 400, message: 'Unsupported TMDB endpoint' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
    // The parameter loop has no maximum number of entries independent of
    // the endpoint's allowed keys. Test zero, one, two and several entries.
    test.each([{}, { page: 1 }, { page: 2, language: 'en-US' }, {
        page: 500, language: 'en-US', include_adult: false, 'vote_average.gte': 0,
        with_genres: '12|14'
    }])('serializes valid scalar parameters %j', async params => {
        await tmdbRequest('discover/movie', params);
        const url = fetchMock.mock.calls[0][0];
        expect(Object.fromEntries(url.searchParams)).toEqual(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])));
    });
    test('skips undefined, null and empty strings but preserves false and zero', async () => {
        await tmdbRequest('discover/movie', { language: undefined, sort_by: null, with_genres: '', include_adult: false, 'vote_count.gte': 0 });
        expect(Object.fromEntries(fetchMock.mock.calls[0][0].searchParams)).toEqual({ include_adult: 'false', 'vote_count.gte': '0' });
    });
    // The movie discovery endpoint has a finite allowlist of unique keys.
    // Use the full contract, then challenge the boundary with one extra key.
    const movieKeys = `language page include_adult sort_by with_genres without_genres
        vote_average.gte vote_average.lte vote_count.gte vote_count.lte
        with_runtime.gte with_runtime.lte with_watch_providers without_watch_providers
        with_watch_monetization_types watch_region with_original_language with_origin_country
        with_keywords without_keywords with_companies without_companies certification
        certification.gte certification.lte certification_country include_video primary_release_year
        primary_release_date.gte primary_release_date.lte release_date.gte release_date.lte
        region year with_cast with_crew with_people with_release_type`.split(/\s+/).filter(Boolean);
    const fullParams = () => new URLSearchParams(movieKeys.map(key => [key, key === 'page' ? '1' : 'example']));
    test.each([movieKeys.length - 1, movieKeys.length])('accepts %i distinct allowlisted keys', async count => {
        const params = new URLSearchParams([...fullParams()].slice(0, count));
        await tmdbRequest('discover/movie', params);
        expect([...fetchMock.mock.calls[0][0].searchParams]).toEqual([...params]);
    });
    test.each(['page', 'unknown_key'])('rejects n+1 entries with extra key %s', async key => {
        const params = fullParams();
        params.append(key, '1');
        await expect(tmdbRequest('discover/movie', params)).rejects.toMatchObject({ status: 400 });
        expect(fetchMock).not.toHaveBeenCalled();
    });
    test('accepts URLSearchParams and safely encodes a search term', async () => {
        await tmdbRequest('search/movie', new URLSearchParams({ query: 'a & b? + café', page: '2' }));
        const url = fetchMock.mock.calls[0][0];
        expect(url.origin).toBe('https://api.themoviedb.org');
        expect(url.searchParams.get('query')).toBe('a & b? + café');
        expect(url.searchParams.get('page')).toBe('2');
    });
    test.each([
        ['movie/1', { api_key: 'bad' }], ['movie/popular', new URLSearchParams('page=1&page=2')],
        ['movie/popular', new URLSearchParams('page=&page=2')], ['tv/popular', { region: 'US' }],
        ['movie/1/watch/providers', { language: 'en' }]
    ])('rejects unknown or duplicate keys for %s', async (path, params) => {
        await expect(tmdbRequest(path, params)).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Unsupported or duplicate') });
        expect(fetchMock).not.toHaveBeenCalled();
    });
    test.each([{}, [], NaN, Infinity, -Infinity, 1n, Symbol('x')].map(value => [value]))('rejects non-scalar/ nonfinite value %s', async value => {
        await expect(tmdbRequest('movie/popular', { language: value })).rejects.toMatchObject({ status: 400, message: 'TMDB parameters must be scalar values' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
    test.each([499, 500])('accepts a search term of length %i', async length => {
        await tmdbRequest('search/movie', { query: 'a'.repeat(length) });
        expect(fetchMock.mock.calls[0][0].searchParams.get('query')).toHaveLength(length);
    });
    test('rejects length 501', async () => {
        await expect(tmdbRequest('search/movie', { query: 'a'.repeat(501) })).rejects.toMatchObject({ status: 400, message: 'TMDB parameter is too long' });
    });
    test.each([1, 2, 250, 499, 500])('accepts page %i', async page => {
        await tmdbRequest('movie/popular', { page });
        expect(fetchMock.mock.calls[0][0].searchParams.get('page')).toBe(String(page));
    });
    test.each([0, 501, -1, 1.5, '1e2', 'abc', true])('rejects invalid page %s', async page => {
        await expect(tmdbRequest('movie/popular', { page })).rejects.toMatchObject({ status: 400, message: 'Page must be an integer from 1 to 500' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
    // The nested every() loop short-circuits on the first invalid extra.
    test.each(['credits', 'credits,videos', 'credits,videos,watch/providers,release_dates'])('accepts movie extras %s', async extra => {
        await tmdbRequest('movie/1', { append_to_response: extra });
        expect(fetchMock.mock.calls[0][0].searchParams.get('append_to_response')).toBe(extra);
    });
    test.each(['bad,credits', 'credits,bad,videos', 'credits,videos,bad', 'credits,', 'content_ratings'])('rejects invalid extras %s', async extra => {
        await expect(tmdbRequest('movie/1', { append_to_response: extra })).rejects.toMatchObject({ status: 400, message: 'Unsupported append_to_response value' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
    test('TV-only extras are allowed on TV details', async () => {
        await tmdbRequest('tv/1', { append_to_response: 'content_ratings,aggregate_credits' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    test.each([{}, { query: '' }, { query: '   ' }, { query: null }])('requires a nonblank search query %j', async params => {
        await expect(tmdbRequest('search/movie', params)).rejects.toMatchObject({ status: 400, message: 'Search requires a non-empty query' });
    });
    test('valid request without configured token fails before fetch', async () => {
        vi.stubEnv('TMDB_READ_ACCESS_TOKEN', '');
        await expect(tmdbRequest('movie/1')).rejects.toMatchObject({ status: 500 });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('TMDB transport and error translation', () => {
    test('sends a GET with bearer token, no redirects and a 15-second timeout', async () => {
        const data = { id: 7, title: 'Example' };
        fetchMock.mockResolvedValueOnce(success(data));
        await expect(tmdbRequest('movie/7')).resolves.toBe(data);
        expect(fetchMock).toHaveBeenCalledWith(expect.any(URL), {
            method: 'GET', headers: { Authorization: 'Bearer fake-token', Accept: 'application/json' },
            signal: expect.any(AbortSignal), redirect: 'error'
        });
        expect(timeout).toHaveBeenCalledWith(15000);
    });
    test.each([[400,400], [404,404], [422,422], [401,502], [403,502], [500,502]])('maps upstream HTTP %i to %i', async (upstream, expected) => {
        const response = failure(upstream);
        fetchMock.mockResolvedValueOnce(response);
        const result = await outcome(tmdbRequest('movie/1'));
        expect(result.error).toBeInstanceOf(TmdbError);
        expect(result.error).toMatchObject({ status: expected, message: `TMDB request failed: HTTP ${upstream}` });
        expect(response.body.cancel).toHaveBeenCalledOnce();
    });
    test('handles an error response with no body', async () => {
        fetchMock.mockResolvedValueOnce(failure(404, null, false));
        await expect(tmdbRequest('movie/1')).rejects.toMatchObject({ status: 404 });
    });
    test.each(['TimeoutError', 'AbortError', 'TypeError', 'Error'])('translates fetch failure %s', async name => {
        fetchMock.mockRejectedValueOnce(Object.assign(new Error('private upstream details'), { name }));
        await expect(tmdbRequest('movie/1')).rejects.toMatchObject({
            status: ['TimeoutError','AbortError'].includes(name) ? 504 : 502,
            message: ['TimeoutError','AbortError'].includes(name) ? 'TMDB request timed out' : 'TMDB request failed'
        });
    });
    test('JSON parsing failure is translated, not leaked', async () => {
        fetchMock.mockResolvedValueOnce({ ...success(), json: async () => { throw new SyntaxError('invalid JSON'); } });
        await expect(tmdbRequest('movie/1')).rejects.toMatchObject({ status: 502 });
    });
    // Retry-After accepts integer seconds or HTTP dates; zero, past dates
    // and malformed headers must never reduce the pause below one second.
    test.each([['3',3], ['0',1], [null,1], ['invalid',1], [new Date(START+2500).toUTCString(),2], [new Date(START-1000).toUTCString(),1]])('429 Retry-After %s becomes %i seconds', async (header, seconds) => {
        const response = failure(429, header);
        fetchMock.mockResolvedValueOnce(response);
        await expect(tmdbRequest('movie/1')).rejects.toMatchObject({ status: 429, retryAfter: seconds });
        expect(response.body.cancel).toHaveBeenCalledOnce();
    });
});

describe('TMDB shared request scheduler', () => {
    test('empty queue has no work; one, two and several requests start in FIFO order at 25 ms intervals', async () => {
        expect(fetchMock).not.toHaveBeenCalled();
        const starts = [];
        fetchMock.mockImplementation(async url => { starts.push([url.pathname, Date.now()-START]); return success(); });
        const pending = Array.from({ length: 5 }, (_, i) => tmdbRequest(`movie/${i+1}`));
        expect(starts).toEqual([['/3/movie/1',0]]);
        await vi.advanceTimersByTimeAsync(24);
        expect(starts).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(starts).toHaveLength(2);
        await vi.runAllTimersAsync();
        await Promise.all(pending);
        expect(starts).toEqual(Array.from({length:5}, (_, i) => [`/3/movie/${i+1}`, i*25]));
    });
    test('40 starts in the first second; the 41st waits until 1000 ms', async () => {
        const pending = Array.from({length:41}, () => tmdbRequest('movie/1'));
        await vi.advanceTimersByTimeAsync(999);
        expect(fetchMock).toHaveBeenCalledTimes(40);
        await vi.advanceTimersByTimeAsync(1);
        await Promise.all(pending);
        expect(fetchMock).toHaveBeenCalledTimes(41);
    });
    test('in-flight boundary: 31, 32, 33; releasing a slot permits one queued request', async () => {
        const holds = Array.from({length:33}, deferred);
        let started = 0;
        fetchMock.mockImplementation(() => holds[started++].promise);
        const pending = holds.map(() => outcome(tmdbRequest('movie/1')));
        await vi.advanceTimersByTimeAsync(750);
        expect(started).toBe(31);
        await vi.advanceTimersByTimeAsync(25);
        expect(started).toBe(32);
        await vi.advanceTimersByTimeAsync(100);
        expect(started).toBe(32);
        holds[0].resolve(success());
        await vi.advanceTimersByTimeAsync(0);
        expect(started).toBe(33);
        holds.forEach(h => h.resolve(success()));
        expect((await Promise.all(pending)).every(r => !r.error)).toBe(true);
    });
    test('pending boundary: 199, 200 and 201; overflow rejected and queue recovers', async () => {
        const holds = Array.from({length:32}, deferred);
        let started = 0;
        fetchMock.mockImplementation(() => started < 32 ? holds[started++].promise : (started++, Promise.resolve(success())));
        const active = holds.map(() => outcome(tmdbRequest('movie/1')));
        await vi.advanceTimersByTimeAsync(775);
        expect(started).toBe(32);
        const queued = Array.from({length:199}, () => outcome(tmdbRequest('movie/2')));
        queued.push(outcome(tmdbRequest('movie/3'))); // 200th waiting request is accepted.
        await expect(tmdbRequest('movie/4')).rejects.toMatchObject({status:503, retryAfter:1});
        expect(started).toBe(32);
        holds.forEach(h => h.resolve(success()));
        await vi.runAllTimersAsync();
        expect((await Promise.all([...active,...queued])).every(r => !r.error)).toBe(true);
        expect(started).toBe(232);
        const next = tmdbRequest('movie/5');
        await vi.runAllTimersAsync();
        await expect(next).resolves.toEqual({results:[]});
    });
    test('429 pauses queued requests without automatically retrying the failed request', async () => {
        fetchMock.mockResolvedValueOnce(failure(429, '2', false));
        const first = outcome(tmdbRequest('movie/1'));
        const second = tmdbRequest('movie/2');
        expect((await first).error).toMatchObject({status:429,retryAfter:2});
        await vi.advanceTimersByTimeAsync(1999);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        await expect(second).resolves.toEqual({results:[]});
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    test('a later short 429 cannot shorten an existing longer pause', async () => {
        const a = deferred(), b = deferred();
        fetchMock.mockImplementationOnce(() => a.promise).mockImplementationOnce(() => b.promise);
        const first = outcome(tmdbRequest('movie/1'));
        const second = outcome(tmdbRequest('movie/2'));
        const third = tmdbRequest('movie/3');
        await vi.advanceTimersByTimeAsync(25);
        a.resolve(failure(429,'3')); b.resolve(failure(429,'1'));
        await Promise.all([first,second]);
        await vi.advanceTimersByTimeAsync(2999);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(1);
        await third;
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    test('rejected fetch releases a slot and allows following work', async () => {
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        const first = outcome(tmdbRequest('movie/1'));
        const second = tmdbRequest('movie/2');
        await vi.runAllTimersAsync();
        expect((await first).error).toMatchObject({status:502});
        await expect(second).resolves.toEqual({results:[]});
    });
});
