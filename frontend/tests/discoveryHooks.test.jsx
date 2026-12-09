// @vitest-environment jsdom
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import useDiscovery from '../src/utils/useDiscovery.js';
import useLandingSections from '../src/utils/useLandingSections.js';
import { sessionKey, writeSession, readSession } from '../src/utils/discoverySession.mjs';
import { tmdbRequest } from '../src/api/tmdbClient.js';
import { deferred } from './helpers/deferred.js';
vi.mock('../src/api/tmdbClient.js',()=>({tmdbRequest:vi.fn()}));
const wrapper=({children})=><MemoryRouter initialEntries={['/search']}>{children}</MemoryRouter>;
const settings=sessionKey('/search','settings');
const results=sessionKey('/search','results');
beforeEach(()=>{sessionStorage.clear();vi.resetAllMocks();tmdbRequest.mockResolvedValue({results:[]});});
afterEach(cleanup);

test('default discovery has no active filter or category',()=>{
    const {result}=renderHook(useDiscovery,{wrapper});
    expect(result.current).toMatchObject({filters:{},query:'',streaming:false,activeCategory:null,isFiltered:false,request:{query:''}});
});
test('restores valid settings and ignores non-string query and non-boolean streaming',()=>{
    writeSession(settings,{filters:{genreIds:[35,35]},query:'test',streaming:true});
    const h=renderHook(useDiscovery,{wrapper});
    expect(h.result.current).toMatchObject({filters:{genreIds:[35]},query:'test',activeCategory:'Streaming Services',isFiltered:true});
    h.unmount();writeSession(settings,{filters:{},query:5,streaming:'true'});
    const next=renderHook(useDiscovery,{wrapper});expect(next.result.current).toMatchObject({query:'',streaming:false});
});
test('malformed restored filter state is discarded',()=>{
    writeSession(settings,{filters:{genreIds:123},query:'discard',streaming:true});
    const {result}=renderHook(useDiscovery,{wrapper});expect(result.current).toMatchObject({filters:{},query:'',streaming:false});
});
test('category toggling preserves query and selecting streaming twice returns to prior filters',()=>{
    const {result}=renderHook(useDiscovery,{wrapper});
    act(()=>result.current.search('  Batman  '));expect(result.current.request.query).toBe('Batman');
    act(()=>result.current.selectCategory('Movies'));expect(result.current.activeCategory).toBe('Movies');
    act(()=>result.current.selectCategory('Streaming Services'));expect(result.current.activeCategory).toBe('Streaming Services');
    act(()=>result.current.selectCategory('Streaming Services'));expect(result.current.activeCategory).toBe('Movies');
    act(()=>result.current.selectCategory('Movies'));expect(result.current.filters).toEqual({});
    expect(result.current.query).toBe('Batman');expect(result.current.isFiltered).toBe(true);
});
test('selecting a preset from streaming mode applies it rather than clearing it',()=>{
    const {result}=renderHook(useDiscovery,{wrapper});
    act(()=>result.current.selectCategory('Movies'));
    act(()=>result.current.selectCategory('Streaming Services'));
    act(()=>result.current.selectCategory('Movies'));
    expect(result.current).toMatchObject({streaming:false,activeCategory:'Movies',filters:{mediaTypes:['movie']}});
});
test('applying filters or searching exits streaming; clear removes only this route results',()=>{
    const other=sessionKey('/home','results');writeSession(other,{keep:true});writeSession(results,{old:true});
    const {result}=renderHook(useDiscovery,{wrapper});
    act(()=>result.current.selectCategory('Streaming Services'));
    act(()=>result.current.applyFilters({genreIds:[27,27]}));expect(result.current).toMatchObject({filters:{genreIds:[27]},streaming:false});
    act(()=>result.current.selectCategory('Streaming Services'));
    act(()=>result.current.search('  x  '));expect(result.current).toMatchObject({query:'x',streaming:false});
    expect(readSession(settings)).toEqual({filters:{genreIds:[27]},query:'x',streaming:false});
    act(()=>result.current.clearAll());expect(result.current).toMatchObject({filters:{},query:'',streaming:false,isFiltered:false});
    expect(readSession(results)).toBeNull();expect(readSession(other)).toEqual({keep:true});
    expect(readSession(settings)).toEqual({filters:{},query:'',streaming:false});
});
// The definitions loop is variable length; definitions lacking a path skip
// their request but retain an empty section. There is no defined maximum.
test.each([0,1,2,6])('landing sections loop with %i definitions',async n=>{
    const definitions=Array.from({length:n},(_,i)=>({title:`row${i}`,path:`movie/${i}`,type:'movie'}));
    tmdbRequest.mockResolvedValue({results:[{id:1},{id:2,media_type:'person'},{id:3,media_type:'tv'}]});
    const {result}=renderHook(()=>useLandingSections(definitions));
    await act(async()=>{});
    await waitFor(()=>expect(result.current.sections).toEqual(definitions.map(({title})=>({title,items:[{id:1,media_type:'movie'},{id:3,media_type:'tv'}]}))));
    expect(tmdbRequest).toHaveBeenCalledTimes(n);
});
test('landing rows handle missing path, missing results and isolated API failure',async()=>{
    const definitions=[{title:'Skip'},{title:'Empty',path:'movie/empty'},{title:'Bad',path:'tv/bad'},{title:'Good',path:'tv/good',type:'tv'}];
    tmdbRequest.mockImplementation(async path=>{if(path==='tv/bad')throw new Error('offline');return path==='tv/good'?{results:[{id:7}]}:{};});
    const {result}=renderHook(()=>useLandingSections(definitions));
    await waitFor(()=>expect(result.current.errors).toEqual(['Bad: offline']));
    await waitFor(()=>expect(result.current.sections.at(-1).items).toEqual([{id:7,media_type:'tv'}]));
    expect(result.current.sections.slice(0,3).every(s=>s.items.length===0)).toBe(true);expect(tmdbRequest).toHaveBeenCalledTimes(3);
});
test.each([false,true])('old landing request cannot update state after definitions change; reject=%s',async reject=>{
    const old=deferred();tmdbRequest.mockReturnValueOnce(old.promise).mockResolvedValueOnce({results:[{id:2}]});
    const h=renderHook(({definitions})=>useLandingSections(definitions),{initialProps:{definitions:[{title:'Same',path:'old',type:'movie'}]}});
    const signal=tmdbRequest.mock.calls[0][2].signal;
    h.rerender({definitions:[{title:'Same',path:'new',type:'movie'}]});
    await waitFor(()=>expect(h.result.current.sections[0].items).toEqual([{id:2,media_type:'movie'}]));expect(signal.aborted).toBe(true);
    await act(async()=>{if(reject)old.reject(new Error('stale'));else old.resolve({results:[{id:1}]});});
    expect(h.result.current.sections[0].items).toEqual([{id:2,media_type:'movie'}]);expect(h.result.current.errors).toEqual([]);
});
