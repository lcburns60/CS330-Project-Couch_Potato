import { beforeEach, afterEach, describe, expect, test, vi } from 'vitest';

// Test the HTTP contract, not the server. Each test supplies a fake fetch
// response, so neither a running backend nor a real .env file is required.
const base = 'https://example.test';
let client, prices, reviews, tmdbRequest, fetchMock;
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json', ...headers }
});
beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv('VITE_API_BASE', base + '/');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    client = await import('../src/api/client.js');
    prices = await import('../src/api/titlePrices.js');
    ({ tmdbRequest } = await import('../src/api/tmdbClient.js'));
    // reviews.js does not remove a trailing slash. Use the normal configured URL.
    vi.stubEnv('VITE_API_BASE', base);
    reviews = await import('../src/utils/reviews.js');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('apiRequest: serialization and response paths', () => {
    test('GET without a body sends cookies and reads JSON', async () => {
        fetchMock.mockResolvedValue(json({ user: null }));
        expect(await client.apiRequest('/auth/test')).toEqual({ user: null });
        expect(fetchMock).toHaveBeenCalledWith(base + '/auth/test', {
            credentials: 'include', headers: {}, body: undefined
        });
    });
    test('object body is serialized; caller headers and cancellation are retained', async () => {
        const signal = new AbortController().signal;
        fetchMock.mockResolvedValue(json({ ok: true }));
        await client.apiRequest('/example', { method: 'POST', body: { a: 1 }, signal,
            credentials: 'omit', headers: { 'X-Test': 'yes' } });
        expect(fetchMock).toHaveBeenCalledWith(base + '/example', {
            method: 'POST', credentials: 'include', signal, body: '{"a":1}',
            headers: { 'Content-Type': 'application/json', 'X-Test': 'yes' }
        });
    });
    test('already serialized strings are not double encoded', async () => {
        fetchMock.mockResolvedValue(json({}));
        await client.apiRequest('/example', { body: '{"x":1}', headers: { 'Content-Type': 'custom/type' } });
        expect(fetchMock.mock.calls[0][1]).toMatchObject({body: '{"x":1}', headers: {'Content-Type':'custom/type'}});
    });
    test.each([null, '', 0, false])('falsy body %j follows the no-serialization branch', async body => {
        fetchMock.mockResolvedValue(json({}));
        await client.apiRequest('/example', {body});
        expect(fetchMock.mock.calls[0][1]).toMatchObject({body, headers: {}});
    });
    test('text and missing content-type use the text parser', async () => {
        fetchMock.mockResolvedValueOnce(new Response('hello')).mockResolvedValueOnce(new Response(null, {status: 204}));
        expect(await client.apiRequest('/text')).toBe('hello');
        expect(await client.apiRequest('/empty')).toBe('');
    });
    test.each([[{error:'Conflict'}, 'Conflict'], [{error:''}, 'Request failed'], [{}, 'Request failed']])(
        'JSON error %j preserves status and payload', async (data, message) => {
            fetchMock.mockResolvedValue(json(data, 409));
            const error = await client.apiRequest('/bad').catch(e => e);
            expect(error).toBeInstanceOf(client.ApiError);
            expect(error).toMatchObject({ name:'ApiError', message, status:409, data });
        });
    test('text errors use a generic message', async () => {
        fetchMock.mockResolvedValue(new Response('bad gateway', {status:502}));
        await expect(client.apiRequest('/bad')).rejects.toMatchObject({message:'Request failed', status:502, data:'bad gateway'});
    });
    test('network and JSON parsing failures are propagated', async () => {
        const failure = new Error('offline');
        fetchMock.mockRejectedValueOnce(failure).mockResolvedValueOnce(new Response('{', {headers:{'Content-Type':'application/json'}}));
        await expect(client.apiRequest('/bad')).rejects.toBe(failure);
        await expect(client.apiRequest('/bad')).rejects.toBeInstanceOf(SyntaxError);
    });
    test('empty base URL is rejected during module initialization', async () => {
        vi.resetModules();
        vi.stubEnv('VITE_API_BASE', '');
        await expect(import('../src/api/client.js')).rejects.toThrow('Missing required environment variable');
    });
});

describe('API wrapper contracts', () => {
    const signal = new AbortController().signal;
    // Each wrapper has no branches of its own. A parameterized test checks all
    // public endpoints, verbs, and bodies without repeating HTTP setup code.
    test.each([
        ['authApi','session',[], '/auth/test', undefined, undefined],
        ['authApi','login',[{email:'a',password:'b'}], '/auth/login','POST',{email:'a',password:'b'}],
        ['authApi','logout',[], '/auth/logout','POST',undefined],
        ['authApi','register',[{username:'a'}], '/auth/register','POST',{username:'a'}],
        ['userMediaApi','getRecent',[signal], '/user-media/recent',undefined,undefined,signal],
        ['userMediaApi','recordView',['movie',7], '/user-media/recent','POST',{mediaType:'movie',mediaId:7}],
        ['userMediaApi','getList',['favorite',signal], '/user-media/lists/favorite',undefined,undefined,signal],
        ['userMediaApi','getMembership',['tv',7,signal], '/user-media/membership/tv/7',undefined,undefined,signal],
        ['userMediaApi','addToList',['favorite','movie',7], '/user-media/lists/favorite/movie/7','PUT',undefined],
        ['userMediaApi','removeFromList',['watchlist','tv',7], '/user-media/lists/watchlist/tv/7','DELETE',undefined],
        ['accountApi','getProfile',[signal], '/account/profile',undefined,undefined,signal],
        ['accountApi','updateBio',['hello'], '/account/profile','PATCH',{bio:'hello'}],
        ['accountApi','updateAvatar',['data:image/png;base64,AA'], '/account/avatar','PUT',{imageDataUrl:'data:image/png;base64,AA'}],
        ['accountApi','removeAvatar',[], '/account/avatar','DELETE',undefined],
        ['accountApi','changeUsername',['new'], '/account/username','PATCH',{username:'new'}],
        ['accountApi','changePassword',['old','new'], '/account/password','PATCH',{currentPassword:'old',newPassword:'new'}],
        ['accountApi','clearData',['pw'], '/account/data','DELETE',{password:'pw'}],
        ['accountApi','deleteAccount',['pw'], '/account','DELETE',{password:'pw'}]
    ])('%s.%s uses its intended endpoint', async (group, method, args, path, verb, body, expectedSignal) => {
        fetchMock.mockResolvedValue(json({ok:true}));
        expect(await client[group][method](...args)).toEqual({ok:true});
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe(base + path);
        expect(options.method).toBe(verb);
        expect(options.body).toBe(body === undefined ? undefined : JSON.stringify(body));
        expect(options.signal).toBe(expectedSignal);
        expect(options.credentials).toBe('include');
    });
});

describe('title pricing client', () => {
    test.each([0,-1,1.5,NaN,Infinity,'abc',null,'',Number.MAX_SAFE_INTEGER + 1])('rejects bad ID %j before fetch', async id => {
        await expect(prices.getTitlePrices(id,'movie')).rejects.toThrow(TypeError);
        expect(fetchMock).not.toHaveBeenCalled();
    });
    test.each(['tv','person','',null])('rejects unsupported media type %j', async type => {
        await expect(prices.getTitlePrices(1,type)).rejects.toThrow('mediaType');
        expect(fetchMock).not.toHaveBeenCalled();
    });
    test.each([[1,'movie'],['2','show'],[Number.MAX_SAFE_INTEGER,'movie']])('accepts valid ID %j and type %s', async (id,type) => {
        const signal = new AbortController().signal;
        fetchMock.mockResolvedValue(json({offers:[]}));
        expect(await prices.getTitlePrices(id,type,{signal})).toEqual({offers:[]});
        expect(fetchMock).toHaveBeenCalledWith(`${base}/api/title-prices/${type}/${id}`, {credentials:'include',signal});
    });
    test('HTTP errors report the status', async () => {
        fetchMock.mockResolvedValue(json({},503));
        await expect(prices.getTitlePrices(1,'movie')).rejects.toThrow('HTTP 503');
    });
});

describe('TMDB client: additional paths and loop boundaries', () => {
    // The parameter loop has no defined maximum. Exercise 0, 1, 2 and m entries;
    // the existing tests cover the mixed accepted/rejected parameter case.
    test.each([0,1,2,8])('serializes %i query parameters', async n => {
        const params = Object.fromEntries(Array.from({length:n}, (_,i)=>[`p${i}`,`a & ${i}`]));
        const signal = new AbortController().signal;
        fetchMock.mockResolvedValue(json({results:[]}));
        await tmdbRequest('search/movie',params,{signal});
        const [url, options] = fetchMock.mock.calls[0];
        expect(Object.fromEntries(new URL(url).searchParams)).toEqual(params);
        expect(url.includes('?')).toBe(n > 0);
        expect(options).toEqual({signal,credentials:'include'});
    });
    test('undefined/null/empty are skipped, but zero and false are meaningful', async () => {
        fetchMock.mockResolvedValue(json({}));
        await tmdbRequest('search/movie',{a:undefined,b:null,c:'',d:0,e:false});
        expect(Object.fromEntries(new URL(fetchMock.mock.calls[0][0]).searchParams)).toEqual({d:'0',e:'false'});
    });
    test.each([()=>json({},500),()=>new Response('not JSON',{status:502})])('falls back to HTTP status if no error message exists', async makeResponse => {
        const response = makeResponse();
        fetchMock.mockResolvedValue(response);
        await expect(tmdbRequest('movie/1')).rejects.toMatchObject({status:response.status,message:`TMDB request failed: HTTP ${response.status}`,retryAfter:null});
    });
    test('network cancellation is propagated', async () => {
        const err = new DOMException('aborted','AbortError');
        fetchMock.mockRejectedValue(err);
        await expect(tmdbRequest('movie/1')).rejects.toBe(err);
    });
});

describe('review API', () => {
    const review = {mediaType:'movie',mediaId:1,mediaTitle:'Film',title:'Good',rating:4,text:'Nice'};
    test('public review lookup passes query fields and cookies', async () => {
        fetchMock.mockResolvedValue(json([review]));
        expect(await reviews.loadReviews('movie',1)).toEqual([review]);
        expect(fetchMock).toHaveBeenCalledWith(base+'/reviews?mediaType=movie&mediaId=1',{credentials:'include'});
    });
    test('save, list and delete use the correct request contract', async () => {
        fetchMock.mockResolvedValueOnce(json(review)).mockResolvedValueOnce(json([review])).mockResolvedValueOnce(new Response(null,{status:204}));
        expect(await reviews.saveReview(review)).toEqual(review);
        expect(await reviews.loadMyReviews()).toEqual([review]);
        expect(await reviews.deleteReview(7)).toBeUndefined();
        expect(fetchMock).toHaveBeenNthCalledWith(1,base+'/reviews',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(review)});
        expect(fetchMock).toHaveBeenNthCalledWith(2,base+'/reviews/mine',{credentials:'include'});
        expect(fetchMock).toHaveBeenNthCalledWith(3,base+'/reviews/7',{method:'DELETE',credentials:'include'});
    });
    test.each([['saveReview',[review],'Please log in to submit a review.'],['loadMyReviews',[],'Please log in to see your reviews.']])('special 401 path for %s',async (method,args,message)=>{
        fetchMock.mockResolvedValue(json({error:'ignored'},401));
        await expect(reviews[method](...args)).rejects.toThrow(message);
    });
    test.each([['loadReviews',['movie',1],'Unable to load reviews.'],['saveReview',[review],'Unable to save review.'],['loadMyReviews',[],'Unable to load your reviews.'],['deleteReview',[1],'Unable to delete review.']])('%s handles both backend error messages and unreadable responses',async (method,args,fallback)=>{
        fetchMock.mockResolvedValueOnce(json({error:'custom failure'},500)).mockResolvedValueOnce(new Response('bad',{status:500})).mockResolvedValueOnce(json({},500));
        await expect(reviews[method](...args)).rejects.toThrow('custom failure');
        await expect(reviews[method](...args)).rejects.toThrow(fallback);
        await expect(reviews[method](...args)).rejects.toThrow(fallback);
    });
});
