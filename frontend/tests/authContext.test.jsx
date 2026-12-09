// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { AuthProvider, useAuth } from '../src/context/AuthContext.jsx';
import { authApi, accountApi } from '../src/api/client.js';
import { deferred } from './helpers/deferred.js';

// The context is real; only its API dependency is replaced. Assertions
// describe the public hook state instead of relying on internal useState calls.
vi.mock('../src/api/client.js',()=>({
    authApi:{session:vi.fn(),login:vi.fn(),logout:vi.fn()},
    accountApi:{changeUsername:vi.fn(),deleteAccount:vi.fn()}
}));
const user={id:7,username:'test'};
beforeEach(()=>{vi.resetAllMocks();authApi.session.mockResolvedValue({user});});
afterEach(cleanup);
async function initialized(){
    const hook=renderHook(()=>useAuth(),{wrapper:AuthProvider});
    await waitFor(()=>expect(hook.result.current.loading).toBe(false));
    return hook;
}

test('initial session is loading until the API resolves, then becomes authenticated',async()=>{
    const session=deferred(); authApi.session.mockReturnValue(session.promise);
    const {result}=renderHook(()=>useAuth(),{wrapper:AuthProvider});
    expect(result.current).toMatchObject({loading:true,authenticated:false,user:null});
    await act(async()=>{session.resolve({user});});
    expect(result.current).toMatchObject({loading:false,authenticated:true,user});
});
test.each([{}, {user:null}])('session without user leaves guest state: %j',async data=>{
    authApi.session.mockResolvedValue(data);
    const {result}=await initialized();
    expect(result.current).toMatchObject({user:null,authenticated:false,loading:false});
});
test('failed session still clears loading',async()=>{
    authApi.session.mockRejectedValue(new Error('offline'));
    const {result}=await initialized();
    expect(result.current).toMatchObject({user:null,authenticated:false,loading:false});
});
test('login fetches session after successful credentials, not before',async()=>{
    authApi.session.mockResolvedValueOnce({user:null}).mockResolvedValueOnce({user});
    authApi.login.mockResolvedValue({});
    const {result}=await initialized();
    const credentials={email:'x@example.test',password:'pw'};
    await act(async()=>{await result.current.login(credentials);});
    expect(authApi.login).toHaveBeenCalledWith(credentials);
    expect(authApi.session).toHaveBeenCalledTimes(2);
    expect(authApi.login.mock.invocationCallOrder[0]).toBeLessThan(authApi.session.mock.invocationCallOrder[1]);
    expect(result.current.user).toEqual(user);
});
test('successful login with no session user remains unauthenticated',async()=>{
    authApi.session.mockResolvedValueOnce({user}).mockResolvedValueOnce({});
    const {result}=await initialized();
    await act(async()=>{await result.current.login({});});
    expect(result.current.authenticated).toBe(false);
});
test('login rejection skips session reload; session reload failure also propagates',async()=>{
    const {result}=await initialized();
    authApi.login.mockRejectedValueOnce(new Error('bad password'));
    await act(async()=>{await expect(result.current.login({})).rejects.toThrow('bad password');});
    expect(authApi.session).toHaveBeenCalledTimes(1);
    authApi.session.mockRejectedValueOnce(new Error('offline'));
    await act(async()=>{await expect(result.current.login({})).rejects.toThrow('offline');});
    expect(result.current.user).toEqual(user);
});
test('changing username replaces the public user; failure preserves old state',async()=>{
    const {result}=await initialized(); const next={...user,username:'new'};
    accountApi.changeUsername.mockResolvedValueOnce({user:next}).mockRejectedValueOnce(new Error('taken'));
    await act(async()=>{expect(await result.current.changeUsername('new')).toEqual(next);});
    expect(result.current.user).toEqual(next);
    await act(async()=>{await expect(result.current.changeUsername('other')).rejects.toThrow('taken');});
    expect(result.current.user).toEqual(next);
});
test('account deletion clears user only after success',async()=>{
    const {result}=await initialized();
    accountApi.deleteAccount.mockRejectedValueOnce(new Error('wrong password')).mockResolvedValueOnce({});
    await act(async()=>{await expect(result.current.deleteAccount('bad')).rejects.toThrow('wrong password');});
    expect(result.current.authenticated).toBe(true);
    await act(async()=>{await result.current.deleteAccount('correct');});
    expect(accountApi.deleteAccount).toHaveBeenLastCalledWith('correct');
    expect(result.current.authenticated).toBe(false);
});
test.each([false,true])('logout clears user even when request fails=%s',async fails=>{
    const {result}=await initialized();
    if(fails)authApi.logout.mockRejectedValue(new Error('offline'));
    await act(async()=>{
        if(fails)await expect(result.current.logout()).rejects.toThrow('offline');
        else await result.current.logout();
    });
    expect(result.current.user).toBeNull();
});
test('useAuth outside provider reports a programmer error',()=>{
    expect(()=>renderHook(()=>useAuth())).toThrow('useAuth must be used inside AuthProvider');
});
