// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import useMediaLists from '../src/utils/useMediaLists.js';
import { useSavedLists } from '../src/context/MediaListsContext.jsx';
// Keep the real mediaKey helper, but supply the public store interface. This
// isolates the details-page hook from the provider's own tests.
vi.mock('../src/context/MediaListsContext.jsx',async importOriginal=>{
    const real=await importOriginal();return {...real,useSavedLists:vi.fn()};
});
// The real context imports the API client at module initialization. Mock it so
// these hook tests do not require VITE_API_BASE or contact a server.
vi.mock('../src/api/client.js',()=>({userMediaApi:{},authApi:{},accountApi:{}}));
let store;
beforeEach(()=>{
    vi.resetAllMocks();store={membership:{favorite:new Set(['movie:7']),watchlist:new Set(['movie:7'])},pending:new Set(),ready:true,error:'',toggle:vi.fn()};
    useSavedLists.mockReturnValue(store);
});
afterEach(cleanup);
test('enabled title reports membership in both lists',()=>{
    const {result}=renderHook(()=>useMediaLists(1,'movie',7));expect(result.current).toMatchObject({bookmarked:true,watchlisted:true,disabled:false,message:'',error:''});
});
test.each([[null,'movie',true,''],[1,'movie',false,''],[1,'person',true,''],[1,'movie',true,'favorite:movie:7'],[1,'movie',true,'watchlist:movie:7']])('disabled toggle: user=%j type=%s ready=%s pending=%s',async (user,type,ready,pending)=>{
    store.ready=ready;if(pending)store.pending.add(pending);
    const {result}=renderHook(()=>useMediaLists(user,type,7));expect(result.current.disabled).toBe(true);
    await act(async()=>{await result.current.toggle('favorite');});expect(store.toggle).not.toHaveBeenCalled();
});
test.each([['favorite',true,'Added to your favorites!'],['favorite',false,'Removed from your favorites.'],['watchlist',true,'Added to your watchlist!'],['watchlist',false,'Removed from your watchlist.'],['favorite',null,'']])('toggle %s returning %j produces the correct message',async (list,saved,message)=>{
    store.toggle.mockResolvedValue(saved);const {result}=renderHook(()=>useMediaLists(1,'movie',7));
    await act(async()=>{await result.current.toggle(list);});expect(store.toggle).toHaveBeenCalledWith(list,'movie',7);expect(result.current.message).toBe(message);expect(result.current.error).toBe('');
});
test.each([new Error('offline'),{}])('failed write exposes specific or fallback error',async error=>{
    store.toggle.mockRejectedValue(error);const {result}=renderHook(()=>useMediaLists(1,'movie',7));
    await act(async()=>{await result.current.toggle('favorite');});expect(result.current.error).toBe(error.message||'Unable to save title.');expect(result.current.message).toBe(result.current.error);
});
test('status is scoped to user and title; global list error has priority',async()=>{
    store.toggle.mockResolvedValue(true);const h=renderHook(({user,id})=>useMediaLists(user,'movie',id),{initialProps:{user:1,id:7}});
    await act(async()=>{await h.result.current.toggle('favorite');});expect(h.result.current.message).toBe('Added to your favorites!');
    h.rerender({user:1,id:8});expect(h.result.current.message).toBe('');expect(h.result.current.bookmarked).toBe(false);
    h.rerender({user:2,id:7});expect(h.result.current.message).toBe('');
    store.error='Unable to load lists';h.rerender({user:1,id:7});expect(h.result.current.message).toBe(store.error);
});
