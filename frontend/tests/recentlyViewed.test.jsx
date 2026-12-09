// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import useRecentlyViewed from '../src/utils/useRecentlyViewed.js';
import { useAuth } from '../src/context/AuthContext.jsx';
import { userMediaApi } from '../src/api/client.js';
import { tmdbRequest } from '../src/api/tmdbClient.js';
import { deferred } from './helpers/deferred.js';
vi.mock('../src/context/AuthContext.jsx',()=>({useAuth:vi.fn()}));
vi.mock('../src/api/client.js',()=>({userMediaApi:{getRecent:vi.fn()}}));
vi.mock('../src/api/tmdbClient.js',()=>({tmdbRequest:vi.fn()}));
const entries=n=>Array.from({length:n},(_,i)=>({mediaType:i%2?'tv':'movie',mediaId:i+1}));
beforeEach(()=>{vi.resetAllMocks();useAuth.mockReturnValue({user:{id:1}});userMediaApi.getRecent.mockResolvedValue([]);tmdbRequest.mockImplementation(async path=>({id:Number(path.split('/')[1])}));});
afterEach(cleanup);

test('no history request for a guest',()=>{
    useAuth.mockReturnValue({user:null});const {result}=renderHook(useRecentlyViewed);
    expect(result.current).toEqual({items:[],error:null,authenticated:false});expect(userMediaApi.getRecent).not.toHaveBeenCalled();
});
// 10 is the batch size, not a maximum for the whole history. 50 is the
// backend history limit, not enforced by this hook. 51 checks robust handling
// if a server returns more than the configured limit.
test.each([0,1,2,5,9,10,11,20,49,50,51])('hydrates %i entries in batches without losing order',async n=>{
    userMediaApi.getRecent.mockResolvedValue(entries(n));
    const hook=renderHook(useRecentlyViewed);
    // Flush the initial async effect even for n=0, where no detail state update occurs.
    await act(async()=>{});
    await waitFor(()=>expect(hook.result.current.items).toHaveLength(n));
    expect(tmdbRequest).toHaveBeenCalledTimes(n);
    expect(hook.result.current.items).toEqual(entries(n).map(x=>({id:x.mediaId,media_type:x.mediaType})));
    expect(hook.result.current.error).toBeNull();
});
test('inner batch displays fulfilled items only, preserving original order across failures',async()=>{
    userMediaApi.getRecent.mockResolvedValue(entries(12));
    tmdbRequest.mockImplementation(async path=>{const id=Number(path.split('/')[1]);if([1,5,10,12].includes(id))throw new Error('unavailable');return {id};});
    const {result}=renderHook(useRecentlyViewed);
    await waitFor(()=>expect(result.current.items.map(x=>x.id)).toEqual([2,3,4,6,7,8,9,11]));
    expect(result.current.error).toBeNull();
});
test('all details rejected still produces empty history without whole-history error',async()=>{
    userMediaApi.getRecent.mockResolvedValue(entries(2));tmdbRequest.mockRejectedValue(new Error('not found'));
    const {result}=renderHook(useRecentlyViewed);await act(async()=>{});
    expect(tmdbRequest).toHaveBeenCalledTimes(2);expect(result.current.items).toEqual([]);expect(result.current.error).toBeNull();
});
test('outer history request failure is exposed',async()=>{
    userMediaApi.getRecent.mockRejectedValue(new Error('history unavailable'));
    const {result}=renderHook(useRecentlyViewed);await waitFor(()=>expect(result.current.error).toBe('history unavailable'));
    expect(tmdbRequest).not.toHaveBeenCalled();
});
test('batch 2 cannot begin until all 10 requests in batch 1 settle',async()=>{
    userMediaApi.getRecent.mockResolvedValue(entries(11));const pending=deferred();
    tmdbRequest.mockImplementation(path=>path.endsWith('/10')?pending.promise:Promise.resolve({id:Number(path.split('/')[1])}));
    const {result}=renderHook(useRecentlyViewed);await waitFor(()=>expect(tmdbRequest).toHaveBeenCalledTimes(10));
    expect(result.current.items).toEqual([]);
    await act(async()=>{pending.resolve({id:10});});
    await waitFor(()=>expect(result.current.items).toHaveLength(11));expect(tmdbRequest).toHaveBeenCalledTimes(11);
});
test('account switch aborts in-flight batch and prevents next batch and stale results',async()=>{
    userMediaApi.getRecent.mockResolvedValue(entries(11));const pending=deferred();tmdbRequest.mockReturnValue(pending.promise);
    const h=renderHook(useRecentlyViewed);await waitFor(()=>expect(tmdbRequest).toHaveBeenCalledTimes(10));
    const signal=tmdbRequest.mock.calls[0][2].signal;
    useAuth.mockReturnValue({user:{id:2}});userMediaApi.getRecent.mockResolvedValue([]);h.rerender();
    expect(signal.aborted).toBe(true);expect(h.result.current.items).toEqual([]);
    await act(async()=>{pending.resolve({id:7});});
    expect(tmdbRequest).toHaveBeenCalledTimes(10);expect(h.result.current.items).toEqual([]);
});
test.each([false,true])('late history response after logout cannot set state; rejection=%s',async rejects=>{
    const pending=deferred();userMediaApi.getRecent.mockReturnValue(pending.promise);
    const h=renderHook(useRecentlyViewed);const signal=userMediaApi.getRecent.mock.calls[0][0];
    useAuth.mockReturnValue({user:null});h.rerender();expect(signal.aborted).toBe(true);
    await act(async()=>{if(rejects)pending.reject(new Error('old error'));else pending.resolve(entries(2));});
    expect(tmdbRequest).not.toHaveBeenCalled();expect(h.result.current).toEqual({items:[],error:null,authenticated:false});
});
