// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { MediaListsProvider, useSavedLists, mediaKey } from '../src/context/MediaListsContext.jsx';
import { useAuth } from '../src/context/AuthContext.jsx';
import { userMediaApi } from '../src/api/client.js';
import { deferred } from './helpers/deferred.js';

vi.mock('../src/context/AuthContext.jsx',()=>({useAuth:vi.fn()}));
vi.mock('../src/api/client.js',()=>({userMediaApi:{getList:vi.fn(),addToList:vi.fn(),removeFromList:vi.fn()}}));
const movie={mediaType:'movie',mediaId:7};
const tv={mediaType:'tv',mediaId:7};
beforeEach(()=>{
    vi.resetAllMocks(); useAuth.mockReturnValue({user:{id:1}});
    userMediaApi.getList.mockImplementation(async type=>type==='favorite'?[movie,tv]:[]);
    userMediaApi.addToList.mockResolvedValue({saved:true});
    userMediaApi.removeFromList.mockResolvedValue({saved:false});
});
afterEach(cleanup);
const mount=()=>renderHook(()=>useSavedLists(),{wrapper:MediaListsProvider});
async function ready(){const h=mount();await waitFor(()=>expect(h.result.current.ready).toBe(true));return h;}

test('guest does not load lists; toggle is disabled',async()=>{
    useAuth.mockReturnValue({user:null}); const {result}=mount();
    expect(result.current).toMatchObject({authenticated:false,ready:false});
    await act(async()=>{expect(await result.current.toggle('favorite','movie',7)).toBeNull();});
    expect(userMediaApi.getList).not.toHaveBeenCalled();expect(userMediaApi.addToList).not.toHaveBeenCalled();
});
// The two lists are fetched together, and IDs are only unique within a media type.
test('successful load derives independent membership sets',async()=>{
    const {result}=await ready();
    expect(userMediaApi.getList).toHaveBeenCalledTimes(2);
    expect(result.current.membership.favorite).toEqual(new Set(['movie:7','tv:7']));
    expect(result.current.membership.watchlist.size).toBe(0);
    expect(mediaKey('movie','007')).toBe('movie:7');
});
for(const n of [0,1,2,8]){
    test(`membership loop: ${n} entries in each list`,async()=>{
        const entries=Array.from({length:n},(_,i)=>({mediaType:'movie',mediaId:i+1}));
        userMediaApi.getList.mockResolvedValue(entries);
        const {result}=await ready();
        expect(result.current.membership.favorite.size).toBe(n);
        expect(result.current.membership.watchlist.size).toBe(n);
    });
}
test.each([new Error('offline'),{}])('load failure reports error and retry can recover',async error=>{
    userMediaApi.getList.mockRejectedValue(error);const {result}=mount();
    await waitFor(()=>expect(result.current.error).toBe(error.message||'Unable to load saved lists.'));
    expect(result.current.ready).toBe(false);
    userMediaApi.getList.mockResolvedValue([]);
    act(()=>result.current.retry());
    await waitFor(()=>expect(result.current.ready).toBe(true));
    expect(result.current.error).toBe('');
    expect(userMediaApi.getList).toHaveBeenCalledTimes(4);
});
test.each([['bad','movie',1],['favorite','person',1],['favorite','movie',0],['favorite','movie',-1],['favorite','movie',1.5],['favorite','movie',NaN],['favorite','movie',4294967296]])('invalid toggle %s/%s/%j skips I/O',async (list,type,id)=>{
    const {result}=await ready();
    await act(async()=>{expect(await result.current.toggle(list,type,id)).toBeNull();});
    expect(userMediaApi.addToList).not.toHaveBeenCalled();expect(userMediaApi.removeFromList).not.toHaveBeenCalled();
});
test.each([1,2,4294967294,4294967295])('valid ID boundary %i can be saved',async id=>{
    const {result}=await ready();
    await act(async()=>{expect(await result.current.toggle('watchlist','movie',String(id))).toBe(true);});
    expect(userMediaApi.addToList).toHaveBeenCalledWith('watchlist','movie',id);
    expect(result.current.membership.watchlist.has(`movie:${id}`)).toBe(true);
});
test('remove only matching media type, keep overlapping TV ID and other list intact',async()=>{
    const {result}=await ready();
    await act(async()=>{expect(await result.current.toggle('favorite','movie',7)).toBe(false);});
    expect(userMediaApi.removeFromList).toHaveBeenCalledWith('favorite','movie',7);
    expect(result.current.lists.favorite).toEqual([tv]);
    expect(result.current.pending.size).toBe(0);
});
test('server saved=false after an add keeps membership absent',async()=>{
    const {result}=await ready();userMediaApi.addToList.mockResolvedValue({saved:false});
    await act(async()=>{expect(await result.current.toggle('watchlist','movie',7)).toBe(false);});
    expect(result.current.membership.watchlist.size).toBe(0);
});
test('pending lock prevents duplicate concurrent writes but allows independent lists',async()=>{
    const {result}=await ready(); const request=deferred(); userMediaApi.addToList.mockReturnValue(request.promise);
    let first, duplicate, other;
    await act(async()=>{first=result.current.toggle('watchlist','movie',8);duplicate=await result.current.toggle('watchlist','movie',8);other=result.current.toggle('favorite','movie',8);});
    expect(duplicate).toBeNull();expect(userMediaApi.addToList).toHaveBeenCalledTimes(2);
    expect(result.current.pending).toEqual(new Set(['watchlist:movie:8','favorite:movie:8']));
    await act(async()=>{request.resolve({saved:true});await Promise.all([first,other]);});
    expect(result.current.pending.size).toBe(0);
    expect(result.current.membership.favorite.has('movie:8')).toBe(true);
    expect(result.current.membership.watchlist.has('movie:8')).toBe(true);
});
test('failed mutation releases lock; a later retry succeeds',async()=>{
    const {result}=await ready();userMediaApi.addToList.mockRejectedValueOnce(new Error('offline'));
    await act(async()=>{await expect(result.current.toggle('watchlist','movie',8)).rejects.toThrow('offline');});
    expect(result.current.pending.size).toBe(0);expect(result.current.membership.watchlist.size).toBe(0);
    await act(async()=>{await result.current.toggle('watchlist','movie',8);});
    expect(result.current.membership.watchlist.has('movie:8')).toBe(true);
});
// Deliberately resolve the old user's requests after the new account loads.
// The provider's key remount and AbortController must prevent stale data leaks.
test.each([false,true])('account change aborts old requests (old requests reject=%s)',async rejectOld=>{
    const old=deferred();userMediaApi.getList.mockReturnValue(old.promise);
    const hook=mount();const signal=userMediaApi.getList.mock.calls[0][1];
    useAuth.mockReturnValue({user:{id:2}});userMediaApi.getList.mockResolvedValue([]);
    hook.rerender();await waitFor(()=>expect(hook.result.current.ready).toBe(true));
    expect(signal.aborted).toBe(true);
    await act(async()=>{if(rejectOld)old.reject(new Error('old failure'));else old.resolve([movie]);});
    expect(hook.result.current.lists).toEqual({favorite:[],watchlist:[]});expect(hook.result.current.error).toBe('');
});
test('useSavedLists outside provider throws',()=>{
    expect(()=>renderHook(()=>useSavedLists())).toThrow('useSavedLists must be used inside MediaListsProvider');
});
