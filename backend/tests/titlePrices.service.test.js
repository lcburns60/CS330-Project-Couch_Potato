import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { NOW, DAY, MINUTE, TITLE, WM_TITLE, snapshot, mapping, plan, offer, source, makeDatabase, callsMatching } from './helpers/titlePrices.js';

// Mock only the outside boundaries. getTitlePrices and its private helpers
// remain real production code. Use the real source normalizer (tested in
// Part 1) so that we also exercise the integration between these two helpers.
const mocks = vi.hoisted(() => ({
    execute: vi.fn(), getConnection: vi.fn(), providers: vi.fn(),
    getSources: vi.fn(), client: vi.fn()
}));
// Supply deterministic API credentials without loading .env or
// requiring real credentials during unit testing.
vi.mock('../config/env.js', () => ({
    default: {
        apiKeys: {
            tmdb: 'fake-tmdb-token',
            watchmode: 'fake-watchmode-key'
        }
    }
}));
vi.mock('../config/database.js', () => ({ default: { execute: mocks.execute, getConnection: mocks.getConnection } }));
vi.mock('../services/tmdbProviders.js', () => ({ getTmdbProviderIds: mocks.providers }));
vi.mock('@watchmode/api-client', () => ({
    // A regular function is required because the service uses `new`.
    WatchmodeClient: function (options) {
        mocks.client(options);
        this.title = { getSources: mocks.getSources };
    }
}));
import { getTitlePrices } from '../services/titlePrices.js';

let db, state, conn;
function providers(categories = {rent:[1]}, details = {}) {
    mocks.providers.mockResolvedValue({providersByType:categories, providerDetailsById:details});
}
const prices = (mediaType = 'movie') => getTitlePrices(TITLE, mediaType);
const first = result => result.providers[0];
const refresh = () => {
    state.poolSnapshot = null;
    // The second pool read represents the refreshed database snapshot.
    state.afterRefresh = snapshot(0);
};
function apiSources(data) { mocks.getSources.mockResolvedValue({response:{ok:true,status:200},data}); }
function expectReleased() {
    expect(callsMatching(conn.execute, /^SELECT RELEASE_LOCK/)).toEqual([
        ['SELECT RELEASE_LOCK(?)', [`wm-price:US:${WM_TITLE}`]]
    ]);
    expect(conn.release).toHaveBeenCalledOnce();
}
beforeEach(() => {
    // Reset mocks to prevent state from leaking between tests.
    vi.resetAllMocks();

    // Use a deterministic timestamp to test exact cache age boundaries.
    vi.spyOn(Date, 'now').mockReturnValue(NOW);

    // Initialize a fresh simulated database for each test.
    db = makeDatabase();
    ({state, connection: conn} = db);

    // Route database operations through the simulated database.
    mocks.execute.mockImplementation(db.poolExecute);
    mocks.getConnection.mockImplementation(db.getConnection);

    // Establish default successful responses from external services.
    providers();
    apiSources([source()]);
});

afterEach(() => {
    // Restore mocked functions, including Date.now().
    vi.restoreAllMocks();
});

describe('Input validation and provider parsing', () => {
    test.each([0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'abc',null,undefined])('rejects invalid TMDB ID %s before any I/O', async id => {
        await expect(getTitlePrices(id,'movie')).rejects.toThrow('TMDB ID must be a positive safe integer');
        expect(mocks.providers).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    test.each(['tv','person','Movie','',null])('rejects unsupported media type %s', async type => {
        await expect(getTitlePrices(TITLE,type)).rejects.toThrow('mediaType must be "movie" or "show"');
        expect(mocks.providers).not.toHaveBeenCalled();
    });
    test('accepts numeric string and forwards normalized ID and show type', async () => {
        const result = await getTitlePrices(String(TITLE),'show');
        expect(mocks.providers).toHaveBeenCalledWith(TITLE,'show');
        expect(result).toMatchObject({tmdbId:TITLE,mediaType:'show',region:'US'});
        expect(callsMatching(db.poolExecute,/FROM wm_title_id_map/)[0][1]).toEqual([TITLE,'show']);
    });
    test.each([{}, {flatrate:[],rent:[],buy:[]}, {free:[1],ads:[2]}])('zero priced providers: returns early without SQL %j', async categories => {
        providers(categories);
        expect(await prices()).toEqual({tmdbId:TITLE,mediaType:'movie',region:'US',providers:[],watchmode:{titleId:null,apiCalled:false,cacheStatus:'not_needed'},warnings:[]});
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    test('missing providersByType is also empty', async () => {
        mocks.providers.mockResolvedValue({});
        expect((await prices()).providers).toEqual([]);
    });
    test.each(['flatrate','rent','buy'])('rejects non-array category %s', async category => {
        providers({[category]:{provider_id:1}});
        await expect(prices()).rejects.toThrow(`TMDB ${category} providers must be an array`);
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    test.each([0,null,{}, {provider_id:-1}, {id:'bad'}])('rejects malformed provider %j', async bad => {
        providers({rent:[bad]});
        await expect(prices()).rejects.toThrow('TMDB provider ID must be a positive safe integer');
    });
    // Nested-loop method: vary the inner provider list with the other two
    // categories empty. There is no specified maximum list length.
    test.each([1,2,5,12])('inner provider loop with %i unique IDs', async n => {
        const ids = Array.from({length:n},(_,i)=>i+1);
        providers({rent:ids}); state.mappings=[]; state.titleRows=[];
        const result = await prices();
        expect(result.providers.map(p=>p.tmdbProviderId)).toEqual(ids);
        const [sql,params] = callsMatching(db.poolExecute,/FROM provider_id_map/)[0];
        expect(params).toEqual(ids);
        expect(sql).toContain(`IN (${ids.map(()=>'?').join(',')})`);
        expect(result.providers.every(p=>p.unresolved[0].reason==='no_wm_provider_mapping')).toBe(true);
    });
    test.each([1,2,3])('outer category loop with %i populated categories and typical inner length', async n => {
        const categories = Object.fromEntries(['flatrate','rent','buy'].slice(0,n).map(k=>[k,[1,2]]));
        providers(categories); state.mappings=[]; state.titleRows=[];
        const result = await prices();
        expect(result.providers).toHaveLength(2);
        expect(first(result).unresolved.map(x=>x.type)).toEqual(['sub','rent','buy'].slice(0,n));
    });
    test('merges repeated provider IDs and supports legacy/object/detail names and logos', async () => {
        providers({flatrate:[1, {provider_id:2,provider_name:'Snake'}],rent:[{providerId:1,providerName:'Camel'}, {id:3,name:'Short'}, 2],buy:[1,4,5]}, {
            4:{providerName:'Details camel',logoPath:'/a.png'}, 5:{provider_name:'Details snake',logo_path:'/b.png'}
        });
        state.mappings=[]; state.titleRows=[];
        const result = await prices();
        expect(result.providers.map(p=>p.providerName)).toEqual(['Camel','Snake','Short','Details camel','Details snake']);
        expect(first(result).unresolved.map(x=>x.type)).toEqual(['sub','rent','buy']);
        expect(result.providers[3]).toMatchObject({logoPath:'/a.png',logoUrl:'https://image.tmdb.org/t/p/w92/a.png'});
        expect(result.providers[4].logoPath).toBe('/b.png');
        expect(first(result).logoUrl).toBeNull();
    });
    test('mapping name fills missing provider name but does not overwrite TMDB name', async () => {
        providers({rent:[1,{id:2,name:'TMDB name'},3]});
        state.mappings=[mapping('WM',1),mapping('WM',2),mapping('UNKNOWN',99)];
        const result = await prices();
        expect(result.providers.map(p=>p.providerName)).toEqual(['Provider 1','TMDB name','TMDB provider 3']);
    });
    test('duplicate Watchmode title mappings fail rather than choosing arbitrarily', async () => {
        state.titleRows=[{watchmode_id:1},{watchmode_id:2}];
        await expect(prices()).rejects.toThrow('Multiple Watchmode titles');
        expect(mocks.getConnection).not.toHaveBeenCalled();
    });
    test('invalid Watchmode ID fails validation', async () => {
        state.titleRows=[{watchmode_id:0}];
        await expect(prices()).rejects.toThrow('Watchmode ID must be a positive safe integer');
    });
    test('propagates TMDB and database read failures', async () => {
        mocks.providers.mockRejectedValueOnce(new Error('TMDB unavailable'));
        await expect(prices()).rejects.toThrow('TMDB unavailable');
        mocks.execute.mockRejectedValueOnce(new Error('DB offline'));
        await expect(prices()).rejects.toThrow('DB offline');
    });
});

describe('Subscription Gauge and Watchmode resolution', () => {
    test('known applicable SG subscription wins, even if Watchmode has a price', async () => {
        providers({flatrate:[1]}); state.mappings=[mapping('SG',1,21),mapping()];
        state.plans=[plan()]; state.offers.sub=[offer()];
        const result=await prices();
        expect(first(result).options).toEqual([expect.objectContaining({priceSource:'SG',price:9.99,monthlyEquivalent:9.99,priceStatus:'known',priceApplicability:'service_plan'})]);
        expect(first(result).unresolved).toEqual([]);
        expect(result.watchmode.refreshStatus).toBe('not_needed');
        expect(mocks.getConnection).not.toHaveBeenCalled();
    });
    test.each([['channel_route','standalone_price_not_verified_for_channel',true],['bundle_component','bundle_option',false],['direct','service_plan',false]])('SG relationship %s determines applicability', async (relationship, applicability, needsWm) => {
        providers({flatrate:[1]}); state.mappings=[mapping('SG',1,21,{relationship_type:relationship}),mapping()];
        state.plans=[plan()]; state.offers.sub=[offer()];
        const result=await prices();
        expect(first(result).options[0].priceApplicability).toBe(applicability);
        expect(first(result).options.map(x=>x.priceSource)).toEqual(needsWm?['SG','WM']:['SG']);
    });
    test('unknown SG price remains null and WM fills the gap', async () => {
        providers({flatrate:[1]}); state.mappings=[mapping('SG',1,21),mapping()];
        state.plans=[plan(1,21,{price:null,monthly_equivalent:null})]; state.offers.sub=[offer(11,{price:null,currency:null})];
        const result=await prices();
        expect(first(result).options).toMatchObject([{priceSource:'SG',price:null,monthlyEquivalent:null,priceStatus:'unknown'}, {priceSource:'WM',price:null,priceStatus:'unknown',priceScope:'unspecified',billingInterval:null}]);
    });
    // Inner loop sizes, with a single mapping. Zero rows is not an error.
    test.each([0,1,2,6])('SG plan loop with %i rows', async n => {
        providers({flatrate:[1]}); state.mappings=[mapping('SG',1,21)];
        state.plans=Array.from({length:n},(_,i)=>plan(i+1));
        const result=await prices();
        expect(first(result).options).toHaveLength(n);
        expect(first(result).unresolved).toHaveLength(n?0:1);
    });
    test('outer SG mapping loop handles duplicates, multiple services and missing plan lists', async () => {
        providers({flatrate:[1]}); state.mappings=[mapping('SG',1,21),mapping('SG',1,21),mapping('SG',1,22),mapping('SG',1,23)];
        state.plans=[plan(1),plan(2),plan(1,22),plan(2,22),plan(2,22)];
        const result=await prices();
        expect(first(result).options.map(o=>[o.sgServiceId,o.planName])).toEqual([[21,'Plan 1'],[21,'Plan 2'],[22,'Plan 1'],[22,'Plan 2']]);
        expect(callsMatching(db.poolExecute,/FROM sg_plan_prices/)[0][1]).toEqual([21,22,23]);
    });
    test.each([0,1,2,7])('WM offer iteration with %i matches', async n => {
        state.offers.rent=Array.from({length:n},(_,i)=>offer(11,{price:String(i+1)}));
        const result=await prices();
        expect(first(result).options).toHaveLength(n);
        expect(first(result).unresolved).toEqual(n?[]:[{type:'rent',reason:'no_matching_wm_offer'}]);
    });
    test('SG applicability search continues past an unknown plan to a known plan', async () => {
        providers({flatrate:[1]}); state.mappings=[mapping('SG',1,21),mapping()];
        state.plans=[plan(1,21,{price:null}),plan(2)]; state.offers.sub=[offer()];
        state.poolSnapshot=null;
        const result=await prices();
        expect(first(result).options.map(o=>o.priceSource)).toEqual(['SG','SG']);
        expect(mocks.getConnection).not.toHaveBeenCalled();
    });
    test('WM ignores unmapped sources, removes exact duplicates, retains different formats/prices/URLs', async () => {
        state.offers.rent=[offer(99),offer(),offer(),offer(11,{offer_format:null,price:null,web_url:null}),offer(11,{offer_format:'4K'}),offer(11,{price:'4.99'}),offer(11,{web_url:'https://example.com/other'})];
        const result=await prices();
        expect(first(result).options).toHaveLength(5);
        expect(first(result).options.every(x=>x.wmSourceId===11)).toBe(true);
        expect(first(result).options[1]).toMatchObject({price:null,priceStatus:'unknown',format:null,webUrl:null});
        expect(first(result).options[0].priceScope).toBe('movie');
    });
    test('show rent and buy prices must not be labeled as full movie prices', async () => {
        providers({rent:[1],buy:[1]}); state.offers.buy=[offer(11,{price:'15.99'})];
        expect(first(await prices('show')).options.map(o=>[o.type,o.priceScope])).toEqual([['rent','unspecified_tv_unit'],['buy','unspecified_tv_unit']]);
    });
    test('SG can cover sub while rent and buy still require title-specific WM prices', async () => {
        providers({flatrate:[1],rent:[1],buy:[1]});
        state.mappings=[mapping('SG',1,21),mapping()]; state.plans=[plan()]; state.offers.buy=[offer()];
        expect(first(await prices()).options.map(o=>[o.type,o.priceSource])).toEqual([['sub','SG'],['rent','WM'],['buy','WM']]);
    });
    test('missing title mapping reports warning and unresolved reason', async () => {
        state.titleRows=[];
        const result=await prices();
        expect(result.watchmode).toMatchObject({titleId:null,apiCalled:false,cacheStatus:'missing_title_id'});
        expect(result.warnings[0]).toContain('no Watchmode ID mapping');
        expect(first(result).unresolved).toEqual([{type:'rent',reason:'no_wm_title_mapping'}]);
        expect(mocks.getConnection).not.toHaveBeenCalled();
    });
    test('missing WM provider mapping avoids pointless refresh', async () => {
        state.mappings=[]; state.poolSnapshot=null;
        const result=await prices();
        expect(first(result).unresolved).toEqual([{type:'rent',reason:'no_wm_provider_mapping'}]);
        expect(mocks.getConnection).not.toHaveBeenCalled();
    });
});

describe('Cache freshness, expiration and retry decisions', () => {
    // Both age comparisons are inclusive. These cases check the exact
    // millisecond before, at, and after each boundary without waiting days.
    test.each([
        [0,'fresh',false], [7*DAY-1,'fresh',false], [7*DAY,'fresh',false],
        [7*DAY+1,'stale_but_usable',true], [29*DAY-1,'stale_but_usable',true],
        [29*DAY,'stale_but_usable',true], [29*DAY+1,'missing_or_expired',true], [-DAY,'fresh',false]
    ])('cache age %i ms gives %s (refresh attempted: %s)', async (age,status,attempted) => {
        state.poolSnapshot=snapshot(age);
        // Refuse a refresh so we can observe the original cache's usability.
        state.lockRows=[{acquired:0}];
        const result=await prices();
        expect(result.watchmode.cacheStatus).toBe(status);
        expect(mocks.getConnection).toHaveBeenCalledTimes(attempted?1:0);
        expect(first(result).options).toHaveLength(status==='missing_or_expired'?0:1);
        expect(first(result).unresolved).toEqual(status==='missing_or_expired'?[{type:'rent',reason:'watchmode_data_missing_or_stale'}]:[]);
        expect(mocks.getSources).not.toHaveBeenCalled();
        expect(callsMatching(db.poolExecute,/FROM wm_(sub|rent|buy)_prices/)).toHaveLength(status==='missing_or_expired'?0:3);
    });
    test.each([new Date(NOW-DAY).toISOString(),new Date(NOW-DAY).toISOString().replace('T',' ').replace('Z','')])('parses UTC date string %s', async date => {
        state.poolSnapshot=snapshot(DAY,{last_success_at:date});
        expect((await prices()).watchmode.cacheStatus).toBe('fresh');
    });
    test.each([null,'not a date',''])('missing/malformed cache date %j is not usable', async date => {
        state.poolSnapshot=snapshot(DAY,{last_success_at:date}); state.lockRows=[{acquired:0}];
        const result=await prices();
        expect(result.watchmode.cacheStatus).toBe('missing_or_expired');
        expect(first(result).options).toEqual([]);
    });
    test('fresh successful snapshot remains usable after a newer failed attempt', async () => {
        state.poolSnapshot=snapshot(DAY,{fetch_status:'failed',last_attempt_at:new Date(NOW)});
        const result=await prices();
        expect(result.watchmode.cacheStatus).toBe('fresh');
        expect(first(result).options).toHaveLength(1);
        expect(mocks.getConnection).not.toHaveBeenCalled();
    });
    test('known SG price means no refresh even when snapshot is expired', async () => {
        providers({flatrate:[1]}); state.mappings=[mapping('SG',1,21),mapping()]; state.plans=[plan()]; state.poolSnapshot=snapshot(30*DAY);
        const result=await prices();
        expect(result.watchmode.refreshStatus).toBe('not_needed');
        expect(first(result).options[0].priceSource).toBe('SG');
        expect(mocks.getConnection).not.toHaveBeenCalled();
    });
    test.each([0,1,30*MINUTE-1])('recent failed attempt %i ms ago enters retry cooldown', async age => {
        state.poolSnapshot=snapshot(8*DAY,{fetch_status:'failed',last_attempt_at:new Date(NOW-age)});
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'retry_cooldown',apiCalled:false,cacheStatus:'stale_but_usable'});
        expect(result.warnings[0]).toContain('retry cooldown');
        expect(first(result).options).toHaveLength(1);
        expect(mocks.getSources).not.toHaveBeenCalled(); expectReleased();
    });
    test.each([30*MINUTE,30*MINUTE+1])('failed attempt at/after cooldown boundary %i ms allows refresh', async age => {
        state.poolSnapshot=snapshot(8*DAY,{fetch_status:'failed',last_attempt_at:new Date(NOW-age)});
        state.afterRefresh=snapshot(0);
        expect((await prices()).watchmode).toMatchObject({refreshStatus:'refreshed',apiCalled:true,cacheStatus:'fresh'});
        expect(mocks.getSources).toHaveBeenCalledOnce(); expectReleased();
    });
    test.each([null,'invalid'])('failed status without a valid attempt time %j permits refresh', async date => {
        state.poolSnapshot=snapshot(8*DAY,{fetch_status:'failed',last_attempt_at:date});
        state.afterRefresh=snapshot(0);
        expect((await prices()).watchmode.refreshStatus).toBe('refreshed');
    });
    test('recent attempt with nonfailed status does not enter cooldown', async () => {
        state.poolSnapshot=snapshot(8*DAY,{fetch_status:'never',last_attempt_at:new Date(NOW)}); state.afterRefresh=snapshot(0);
        expect((await prices()).watchmode.refreshStatus).toBe('refreshed');
    });
});

describe('Watchmode refresh and database transaction paths', () => {
    test.each([[{acquired:0}],[{acquired:null}],[]].map(rows=>[rows]))('lock unavailable %j: do not call API or release an unowned lock', async rows => {
        state.poolSnapshot=null; state.lockRows=rows;
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'refresh_in_progress',apiCalled:false});
        expect(result.warnings[0]).toContain('already in progress');
        expect(mocks.getSources).not.toHaveBeenCalled();
        expect(conn.beginTransaction).not.toHaveBeenCalled();
        expect(callsMatching(conn.execute,/^SELECT RELEASE_LOCK/)).toHaveLength(0);
        expect(conn.release).toHaveBeenCalledOnce();
    });
    test('another worker refreshed before our lock was acquired: recheck prevents duplicate request', async () => {
        refresh(); state.lockSnapshot=snapshot(0); state.lockRows=[{acquired:'1'}];
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'already_fresh',apiCalled:false,cacheStatus:'fresh'});
        expect(mocks.getSources).not.toHaveBeenCalled(); expectReleased();
    });
    // Vary the source loop's length: empty API response is a successful
    // observation, not a failure. All three old cache tables must be cleared.
    test.each([0,1,2,5,12])('successful refresh inserts %i sources and commits once', async n => {
        refresh();
        apiSources(Array.from({length:n},(_,i)=>source('rent',11,{price:i+1})));
        // Simulate the rows MySQL would return after the successful commit.
        // SQL spies below independently verify that these prices were written.
        state.offers.rent=Array.from({length:n},(_,i)=>offer(11,{price:String(i+1)}));
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'refreshed',apiCalled:true,cacheStatus:'fresh'});
        expect(first(result).options.map(option=>option.price)).toEqual(Array.from({length:n},(_,i)=>i+1));
        expect(first(result).unresolved).toEqual(n?[]:[{type:'rent',reason:'no_matching_wm_offer'}]);
        expect(mocks.client).toHaveBeenCalledWith({apiKey:'fake-watchmode-key',timeoutMs:15000});
        expect(mocks.getSources).toHaveBeenCalledWith(String(WM_TITLE),{regions:'US'});
        expect(conn.beginTransaction).toHaveBeenCalledOnce();
        expect(callsMatching(conn.execute,/^DELETE FROM wm_/).map(([sql,params])=>[sql.match(/DELETE FROM (\w+)/)[1],params])).toEqual(['sub','rent','buy'].map(t=>[`wm_${t}_prices`,[WM_TITLE,'US']]));
        expect(callsMatching(conn.execute,/^INSERT INTO wm_rent_prices/)).toHaveLength(n);
        expect(callsMatching(conn.execute,/^INSERT INTO wm_title_fetches/).at(-1)[1]).toEqual([WM_TITLE,'US',n,0,n,0]);
        expect(conn.commit).toHaveBeenCalledOnce(); expect(conn.rollback).not.toHaveBeenCalled(); expectReleased();
        // Invocation order is global across Vitest mocks. This proves the
        // transaction encloses deletion/insertion and precedes releasing the lock.
        const firstDelete=conn.execute.mock.calls.findIndex(([sql])=>sql.startsWith('DELETE'));
        const lastWrite=conn.execute.mock.calls.findLastIndex(([sql])=>sql.startsWith('INSERT'));
        expect(conn.beginTransaction.mock.invocationCallOrder[0]).toBeLessThan(conn.execute.mock.invocationCallOrder[firstDelete]);
        expect(conn.commit.mock.invocationCallOrder[0]).toBeGreaterThan(conn.execute.mock.invocationCallOrder[lastWrite]);
        expect(conn.release.mock.invocationCallOrder[0]).toBeGreaterThan(conn.commit.mock.invocationCallOrder[0]);
    });
    test('mixed types: normalize US records, exclude foreign region, skip unsupported price tables', async () => {
        refresh(); apiSources([source('sub'),source('rent'),source('buy'),source('rent',11,{region:'CA'}),source('free'),source('ads'),source('tve')]);
        await prices();
        const inserts=callsMatching(conn.execute,/^INSERT INTO wm_(sub|rent|buy)_prices/);
        expect(inserts).toHaveLength(3);
        expect(inserts.map(([sql,params])=>[sql.match(/INSERT INTO (\w+)/)[1],params.slice(0,10)])).toEqual(['sub','rent','buy'].map(t=>[`wm_${t}_prices`,[WM_TITLE,11,'Streaming provider','US',t,'HD','3.99','3.99','USD','https://example.com/watch']]));
        expect(JSON.parse(inserts[0][1][10])).toEqual(source('sub'));
        // source_count includes US free/ads/tve observations, but these do
        // not belong in the three paid-price tables.
        expect(callsMatching(conn.execute,/^INSERT INTO wm_title_fetches/).at(-1)[1]).toEqual([WM_TITLE,'US',6,1,1,1]);
    });
    test('only foreign-region sources produces an empty successful US snapshot', async () => {
        refresh(); apiSources([source('rent',11,{region:'CA'})]);
        await prices();
        expect(callsMatching(conn.execute,/^INSERT INTO wm_(sub|rent|buy)_prices/)).toHaveLength(0);
        expect(callsMatching(conn.execute,/^INSERT INTO wm_title_fetches/).at(-1)[1]).toEqual([WM_TITLE,'US',0,0,0,0]);
        expect(conn.commit).toHaveBeenCalledOnce();
    });
    test.each([
        ['HTTP error',{response:{ok:false,status:503},data:[]},'Watchmode returned HTTP 503'],
        ['non-array response',{response:{ok:true},data:{}},'Watchmode returned a non-array'],
        ['malformed source',{response:{ok:true},data:[source(),null]},'Invalid Watchmode source record']
    ])('%s preserves old cache and records failure', async (_,response,message) => {
        state.poolSnapshot=snapshot(8*DAY); mocks.getSources.mockResolvedValue(response);
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'failed',apiCalled:true,cacheStatus:'stale_but_usable'});
        expect(result.warnings[0]).toContain(message);
        expect(first(result).options).toHaveLength(1);
        expect(conn.beginTransaction).not.toHaveBeenCalled();
        expect(callsMatching(conn.execute,/^DELETE/)).toHaveLength(0);
        expect(callsMatching(conn.execute,/^INSERT INTO wm_title_fetches/).at(-1)[1][2]).toContain(message);
        expectReleased();
    });
    test('API exception: recorded message truncated to 1000 characters; expired cache not exposed', async () => {
        state.poolSnapshot=snapshot(30*DAY); const message='x'.repeat(1100);
        mocks.getSources.mockRejectedValue(new Error(message));
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'failed',apiCalled:true,cacheStatus:'missing_or_expired'});
        expect(first(result).options).toEqual([]);
        expect(callsMatching(conn.execute,/^INSERT INTO wm_title_fetches/).at(-1)[1]).toEqual([WM_TITLE,'US',message.slice(0,1000)]);
        expectReleased();
    });
    test.each([
        ['first delete',/^DELETE FROM wm_sub_prices/], ['last delete',/^DELETE FROM wm_buy_prices/],
        ['offer insert',/^INSERT INTO wm_rent_prices/], ['success metadata',/VALUES .*'success'/]
    ])('failure during %s rolls back all replacement writes', async (_,pattern) => {
        state.poolSnapshot=snapshot(8*DAY); state.fail=sql=>pattern.test(sql);
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'failed',apiCalled:true,cacheStatus:'stale_but_usable'});
        expect(conn.rollback).toHaveBeenCalledOnce(); expect(conn.commit).not.toHaveBeenCalled();
        expect(first(result).options).toHaveLength(1); expectReleased();
        expect(callsMatching(conn.execute,/^INSERT INTO wm_title_fetches/).at(-1)[1][2]).toBe('simulated SQL failure');
    });
    test('commit failure attempts rollback', async () => {
        state.poolSnapshot=null; conn.commit.mockRejectedValue(new Error('commit failed'));
        expect((await prices()).warnings[0]).toContain('commit failed');
        expect(conn.rollback).toHaveBeenCalledOnce(); expectReleased();
    });
    test('beginTransaction failure does not roll back a transaction that never started', async () => {
        state.poolSnapshot=null; conn.beginTransaction.mockRejectedValue(new Error('begin failed'));
        expect((await prices()).warnings[0]).toContain('begin failed');
        expect(conn.rollback).not.toHaveBeenCalled(); expectReleased();
    });
    test('rollback failure is reported and lock still released', async () => {
        state.poolSnapshot=null; state.fail=sql=>sql.startsWith('DELETE');
        conn.rollback.mockRejectedValue(new Error('rollback failed'));
        expect((await prices()).warnings[0]).toContain('rollback failed'); expectReleased();
    });
    test('attempt metadata failure prevents API call', async () => {
        state.poolSnapshot=null; state.fail=sql=>sql.includes("'never'");
        expect((await prices()).watchmode).toMatchObject({refreshStatus:'failed',apiCalled:false});
        expect(mocks.getSources).not.toHaveBeenCalled(); expectReleased();
    });
    test('client construction failure prevents API call', async () => {
        state.poolSnapshot=null; mocks.client.mockImplementationOnce(()=>{throw new Error('constructor failed');});
        const result=await prices();
        expect(result.watchmode).toMatchObject({refreshStatus:'failed',apiCalled:false});
        expect(result.warnings[0]).toContain('constructor failed'); expectReleased();
    });
    test('failure recording an error does not replace original upstream error', async () => {
        state.poolSnapshot=null; state.fail=sql=>sql.includes("'failed'");
        mocks.getSources.mockRejectedValue(new Error('original error'));
        expect((await prices()).warnings[0]).toContain('original error'); expectReleased();
    });
    test('lock SQL fails before acquisition: connection released, no unlock attempted', async () => {
        state.poolSnapshot=null; state.fail=sql=>sql.startsWith('SELECT GET_LOCK');
        expect((await prices()).watchmode).toMatchObject({refreshStatus:'failed',apiCalled:false});
        expect(callsMatching(conn.execute,/^SELECT RELEASE_LOCK/)).toHaveLength(0);
        expect(conn.release).toHaveBeenCalledOnce();
    });
    test('state recheck fails after acquisition: lock is released', async () => {
        state.poolSnapshot=null; state.fail=sql=>sql.includes('FROM wm_title_fetches');
        expect((await prices()).watchmode.refreshStatus).toBe('failed'); expectReleased();
    });
    test('unlock SQL failure cannot suppress result or skip connection release', async () => {
        refresh(); state.fail=sql=>sql.startsWith('SELECT RELEASE_LOCK');
        expect((await prices()).watchmode.refreshStatus).toBe('refreshed'); expectReleased();
    });
    test('connection acquisition failure propagates without using nonexistent connection', async () => {
        state.poolSnapshot=null; mocks.getConnection.mockRejectedValueOnce(new Error('pool exhausted'));
        await expect(prices()).rejects.toThrow('pool exhausted');
        expect(conn.release).not.toHaveBeenCalled();
    });
});
