import { test } from 'vitest';
import assert from 'node:assert/strict';
import { validateDraft, normalizeFilters, mergeOptions, appendUnique } from '../src/utils/discoveryState.mjs';
import { categoryFilters, createMediaFilter, filterSavedMedia } from '../src/utils/mediaFilterCore.mjs';

// Existing tests cover the major successful search/discover paths. These
// tests target individual short-circuit guards and loop boundaries missing
// from those tests. No React or network is needed for this pure logic.
const cases = [
    [{mediaTypes:[]}, 'Select at least one media type.'],
    [{mediaTypes:['person']}, 'Enter search text to search for people.'],
    [{fromDate:'2025-02-01',toDate:'2025-01-01'}, 'The start date must be before the end date.'],
    [{minRating:-0.01}, 'Rating must be between 0 and 10.'],
    [{maxRating:10.01}, 'Rating must be between 0 and 10.'],
    [{minRating:'abc'}, 'Rating must be between 0 and 10.'],
    [{minRating:6,maxRating:5}, 'Minimum rating cannot exceed maximum rating.'],
    [{minRuntime:0}, 'Runtime must be a positive whole number of minutes.'],
    [{maxRuntime:1.5}, 'Runtime must be a positive whole number of minutes.'],
    [{minRuntime:100,maxRuntime:99}, 'Minimum runtime cannot exceed maximum runtime.'],
    [{certification:'invalid'}, 'Choose a certification that matches a selected media type.'],
    [{mediaTypes:['movie'],certification:'tv:TV-PG'}, 'Choose a certification that matches a selected media type.'],
    [{keywords:[{id:0,name:'bad'}]}, 'Invalid keyword selection.'],
    [{keywords:[{id:1.5,name:'bad'}]}, 'Invalid keyword selection.'],
    [{minVotes:-1}, 'Minimum votes must be a nonnegative integer.'],
    [{minVotes:0.5}, 'Minimum votes must be a nonnegative integer.']
];
for (const [input,message] of cases) {
    test(`draft validation: ${JSON.stringify(input)}`,()=>assert.equal(validateDraft(input),message));
}
// People-only validation is a long OR expression. Give each operand a
// separate case with all other title-specific filters absent.
for (const [field,value] of Object.entries({genreIds:[1],providerIds:[8],offerTypes:['rent'],fromDate:'2025-01-01',toDate:'2025-01-01',minRating:0,maxRating:10,minRuntime:1,maxRuntime:2,keywords:[{id:1,name:'space'}],certification:'movie:PG',minVotes:0,originalLanguage:'en',sort:'rating'})) {
    test(`people-only rejects ${field}`,()=>assert.match(validateDraft({mediaTypes:['person'],[field]:value},'actor'),/title-specific/));
}
test('valid boundary values: 0 and 10 rating, one minute, zero votes, equal dates and equal ranges',()=>{
    assert.equal(validateDraft({minRating:0,maxRating:10,minRuntime:1,maxRuntime:1,minVotes:0,fromDate:'2025-01-01',toDate:'2025-01-01',certification:'movie:PG'}),'');
    assert.equal(validateDraft({minRating:10,maxRating:10}),'');
    assert.equal(validateDraft({mediaTypes:['person','movie'],minRating:1},'actor'),'');
});
test('normalization deduplicates arrays and keywords; last keyword label wins',()=>{
    assert.deepEqual(normalizeFilters({mediaTypes:['tv','movie','tv'],genreIds:[35,35],providerIds:[8,8],offerTypes:['rent','buy','rent'],keywords:[{id:'4',name:'old'},{id:4,name:'new'}],sort:'auto',region:'GB'}),{genreIds:[35],providerIds:[8],offerTypes:['buy','rent'],keywords:[{id:4,name:'new'}]});
});
// Nested options loop: the outer loop is fixed at two media types. An
// absent/empty inner array skips its body, not the outer loop itself.
for (const n of [0,1,2,7]) {
    test(`mergeOptions: ${n} inner entries, other media type empty`,()=>{
        const entries=Array.from({length:n},(_,i)=>({id:i+1,name:`Name ${i+1}`}));
        assert.deepEqual(mergeOptions({movie:{genres:entries}},'genres','id','name'),entries.map(e=>({id:e.id,label:e.name,logo:undefined,types:['movie']})));
    });
}
test('mergeOptions: both outer groups populated, overlapping IDs and alphabetical sort',()=>{
    const result=mergeOptions({movie:{genres:[{id:1,name:'Zulu'},{id:2,name:'Alpha'}]},tv:{genres:[{id:1,name:'Zulu'},{id:3,name:'Beta'}]}},'genres','id','name');
    assert.deepEqual(result.map(x=>[x.id,x.types]),[[2,['movie']],[3,['tv']],[1,['movie','tv']]]);
});
for (const n of [0,1,2,8]) {
    test(`appendUnique: ${n} incoming items`,()=>{
        const previous=[{media_type:'movie',id:1}];
        const incoming=Array.from({length:n},(_,i)=>({media_type:'movie',id:i+1}));
        assert.deepEqual(appendUnique(previous,incoming),n ? incoming : previous);
        assert.deepEqual(previous,[{media_type:'movie',id:1}]); // do not mutate prior React state
    });
}
const invalidOptions = [
    {mediaTypes:['book']},{page:0},{page:501},{page:1.5},{offerTypes:['unknown']},{sort:'unknown'},
    {genreIds:'1'},{genreIds:[0]},{providerIds:[1.5]},{keywordIds:[Infinity]},
    {certification:'invalid'},{certification:'movie:PG',mediaTypes:['tv']},
    {fromDate:'2025/01/01'},{toDate:'2025-99-99'},{fromDate:'2025-02-30'},
    {fromDate:'2025-03-01',toDate:'2025-02-01'},
    {minRating:-1},{maxRating:11},{minRating:NaN},{minRating:8,maxRating:7},
    {minRuntime:0},{maxRuntime:1.5},{minRuntime:2,maxRuntime:1},{minVotes:-1},{minVotes:0.5}
];
for (const options of invalidOptions) {
    test(`core validation rejects ${JSON.stringify(options)} before I/O`,async()=>{
        let calls=0;
        const {filterMedia}=createMediaFilter(async()=>{calls++;return {};});
        await assert.rejects(filterMedia(options),error=>error instanceof TypeError || error instanceof RangeError);
        assert.equal(calls,0);
    });
}
for (const page of [1,2,250,499,500]) {
    test(`pagination boundary ${page}: cap TMDB's reported total at 500`,async()=>{
        const {filterMedia}=createMediaFilter(async()=>({results:[],total_pages:999}));
        const result=await filterMedia({page,mediaTypes:['movie']});
        assert.equal(result.totalPagesByType.movie,500);
        assert.equal(result.hasMore,page<500);
        assert.equal(result.nextPage,page<500?page+1:null);
    });
}
test('no eligible endpoints or all exhausted endpoints: no requests',async()=>{
    const {filterMedia}=createMediaFilter(async()=>{throw new Error('unexpected request');});
    for (const options of [{mediaTypes:[]},{mediaTypes:['person']},{page:2,totalPagesByType:{movie:1,tv:1}}]) {
        const r=await filterMedia(options);
        assert.deepEqual(r.results,[]); assert.equal(r.hasMore,false);
    }
});
test('relevance merge handles unequal lengths, duplicates, and same ID of different types',async()=>{
    const {filterMedia}=createMediaFilter(async path=>({results:path.endsWith('movie')?[{id:1},{id:1},{id:2}]:[{id:1}],total_pages:1}));
    const result=await filterMedia({query:'test'});
    assert.deepEqual(result.results.map(x=>`${x.media_type}:${x.id}`),['movie:1','tv:1','movie:2']);
});
// At most four workers, but no maximum number of candidates. n+1 here is
// the fifth candidate (must be handled by an existing worker, not dropped).
for (const n of [0,1,2,3,4,5,12]) {
    test(`detail worker loop: ${n} candidates`,async()=>{
        let active=0, peak=0, details=0;
        const {filterMedia}=createMediaFilter(async path=>{
            if(path==='search/movie')return {results:Array.from({length:n},(_,i)=>({id:i+1})),total_pages:1};
            details++; active++; peak=Math.max(peak,active);
            await Promise.resolve(); // yield so workers can overlap without real timers
            active--; return {runtime:90};
        });
        const result=await filterMedia({query:'x',mediaTypes:['movie'],minRuntime:1});
        assert.equal(details,n); assert.equal(peak,Math.min(4,n));
        assert.deepEqual(result.results.map(x=>x.id),Array.from({length:n},(_,i)=>i+1));
    });
}
test('detail failure stops scheduling more work and is propagated',async()=>{
    const failure=new Error('detail failed'); let details=0;
    const {filterMedia}=createMediaFilter(async path=>{
        if(path==='search/movie')return {results:Array.from({length:12},(_,i)=>({id:i+1})),total_pages:1};
        details++; if(path==='movie/1')throw failure;
        await Promise.resolve(); return {runtime:90};
    });
    await assert.rejects(filterMedia({query:'x',mediaTypes:['movie'],minRuntime:1}),e=>e===failure);
    assert.equal(details,4);
});
test('abort between search and detail lookup prevents new requests',async()=>{
    const controller=new AbortController(); let calls=0;
    const {filterMedia}=createMediaFilter(async()=>{calls++;controller.abort();return {results:[{id:1}],total_pages:1};});
    await assert.rejects(filterMedia({query:'x',mediaTypes:['movie'],minRuntime:1},{signal:controller.signal}),{name:'AbortError'});
    assert.equal(calls,1);
});
test('menu metadata handles missing lists and invalid language entries; blank keywords skip I/O',async()=>{
    let calls=0;
    const {getMenuMetadata,getFilterOptions,searchKeywords}=createMediaFilter(async path=>{calls++;return path==='configuration/languages'?[{}, {iso_639_1:'en'}, {english_name:'Missing code'}, {iso_639_1:'en',english_name:'English'}]:{};});
    assert.deepEqual(await getMenuMetadata(),{languages:[{id:'en',label:'English'}],certifications:{movie:[],tv:[]}});
    assert.deepEqual(await getFilterOptions(),{movie:{genres:[],providers:[]},tv:{genres:[],providers:[]}});
    assert.equal(calls,7);
    assert.deepEqual(await searchKeywords('  '),{results:[],total_pages:0});
    assert.equal(calls,7);
});
test('category defaults and unknown categories',()=>{
    for(const value of ['',null,undefined])assert.deepEqual(categoryFilters(value),{});
    assert.throws(()=>categoryFilters('unknown'),RangeError);
});
test('saved title filtering excludes people, handles alternate names, and rejects missing metadata',()=>{
    const items=[{media_type:'person',id:1,name:'Match'},{media_type:'movie',id:1,original_title:'MATCH'},{media_type:'tv',id:1,original_name:'Match',popularity:10}];
    assert.deepEqual(filterSavedMedia(items,{query:'match',sort:'popularity'}).map(x=>x.media_type),['tv','movie']);
    for(const options of [{fromDate:'2020-01-01'},{toDate:'2020-01-01'},{minVotes:0},{originalLanguage:'en'},{keywordIds:[1]},{offerTypes:['rent']},{certification:'movie:PG'}])assert.deepEqual(filterSavedMedia(items,options),[]);
});
