import {test} from 'vitest';
import assert from 'node:assert/strict';
import {filterSavedMedia} from '../src/utils/mediaFilterCore.mjs';

const movie = {media_type:'movie', id:1, title:'Sample movie', runtime:100, vote_average:7, vote_count:100, popularity:10, original_language:'en', release_date:'2020-01-01', genres:[{id:35}], keywords:{keywords:[{id:5}]}, release_dates:{results:[{iso_3166_1:'US',release_dates:[{certification:'PG-13'}]}]}, 'watch/providers':{results:{US:{rent:[{provider_id:8}]}}}};
const tv = {media_type:'tv', id:1, name:'Sample show', episode_run_time:[20,60], vote_average:8, vote_count:500, popularity:100, original_language:'fr', first_air_date:'2023-01-01', genres:[{id:35}], keywords:{results:[{id:6}]}, content_ratings:{results:[{iso_3166_1:'US',rating:'TV-14'}]}, 'watch/providers':{results:{US:{flatrate:[{provider_id:8}]}}}};
const items = [movie,tv];
const keys = data => data.map(x => `${x.media_type}:${x.id}`);
test('default preserves order and mixed media IDs; query matches only saved titles',()=>{
    assert.deepEqual(keys(filterSavedMedia(items)), ['movie:1','tv:1']);
    assert.deepEqual(keys(filterSavedMedia(items,{query:'SHOW'})), ['tv:1']);
    assert.deepEqual(filterSavedMedia(items,{query:'unrelated'}), []);
});
test('rating and runtime bounds are intersections; TV duration must satisfy both',()=>{
    assert.deepEqual(keys(filterSavedMedia(items,{minRating:7,maxRating:7,minRuntime:100,maxRuntime:100})), ['movie:1']);
    assert.deepEqual(filterSavedMedia(items,{minRuntime:30,maxRuntime:50}), []);
    assert.deepEqual(keys(filterSavedMedia(items,{minRuntime:60,maxRuntime:60})), ['tv:1']);
    assert.throws(()=>filterSavedMedia(items,{minRating:9,maxRating:7}));
});
test('keywords and genre use OR within each group and AND between groups',()=>{
    assert.deepEqual(keys(filterSavedMedia(items,{genreIds:[35,99],keywordIds:[5,6],originalLanguage:'fr'})), ['tv:1']);
    assert.deepEqual(filterSavedMedia(items,{genreIds:[99],keywordIds:[5,6]}), []);
});
test('provider and offer match same US availability entry; certification is exact',()=>{
    assert.deepEqual(keys(filterSavedMedia(items,{providerIds:[8],offerTypes:['rent']})), ['movie:1']);
    assert.deepEqual(keys(filterSavedMedia(items,{certification:'tv:TV-14'})), ['tv:1']);
    assert.deepEqual(keys(filterSavedMedia(items,{certification:'movie:PG-13'})), ['movie:1']);
    assert.deepEqual(filterSavedMedia(items,{providerIds:[9],offerTypes:['rent']}), []);
});
test('explicit sorting applies to complete selected list and missing metadata fails bounds',()=>{
    assert.deepEqual(keys(filterSavedMedia(items,{sort:'rating'})), ['tv:1','movie:1']);
    assert.deepEqual(keys(filterSavedMedia(items,{sort:'newest'})), ['tv:1','movie:1']);
    assert.deepEqual(filterSavedMedia([{id:2,media_type:'movie',title:'Unknown'}],{minRuntime:1}), []);
    assert.deepEqual(filterSavedMedia([{id:2,media_type:'movie',title:'Unknown'}],{minRating:1}), []);
});
