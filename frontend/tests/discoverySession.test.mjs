import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { RESULT_TTL_MS, sessionKey, readSession, writeSession, removeSession, readResults } from '../src/utils/discoverySession.mjs';

// A tiny in-memory Storage substitute, not a browser. We can deliberately
// throw storage errors without changing browser permissions or filling a disk.
let storage;
const key = sessionKey('/search','results');
const now = 1_800_000_000_000;
const valid = {requestKey:'q=film',savedAt:now,items:[],pageInfo:{nextPage:2}};
beforeEach(()=>{
    const entries = new Map();
    storage = {
        getItem:vi.fn(k=>entries.get(k) ?? null),
        setItem:vi.fn((k,v)=>entries.set(k,v)),
        removeItem:vi.fn(k=>entries.delete(k))
    };
    vi.stubGlobal('sessionStorage',storage);
});
afterEach(()=>vi.unstubAllGlobals());

test('keys distinguish route and record type; data round-trips and can be removed',()=>{
    expect(new Set([key,sessionKey('/home','results'),sessionKey('/search','settings')]).size).toBe(3);
    expect(readSession(key)).toBeNull();
    writeSession(key,valid);
    expect(readSession(key)).toEqual(valid);
    removeSession(key);
    expect(readSession(key)).toBeNull();
});
test('malformed JSON, blocked storage, quota errors and circular values do not crash discovery',()=>{
    storage.setItem(key,'not JSON');
    expect(readSession(key)).toBeNull();
    storage.getItem.mockImplementation(()=>{throw new Error('blocked');});
    expect(readSession(key)).toBeNull();
    storage.setItem.mockImplementation(()=>{throw new Error('quota');});
    expect(()=>writeSession(key,valid)).not.toThrow();
    storage.removeItem.mockImplementation(()=>{throw new Error('blocked');});
    expect(()=>removeSession(key)).not.toThrow();
    const circular={}; circular.self=circular;
    expect(()=>writeSession(key,circular)).not.toThrow();
});
// One test for each operand in the readResults rejection guard. Keep all
// other fields valid so a previous condition cannot hide the target branch.
test.each([
    ['no cache',null], ['different request',{...valid,requestKey:'different'}],
    ['missing timestamp',{...valid,savedAt:undefined}], ['string timestamp',{...valid,savedAt:String(now)}],
    ['future timestamp',{...valid,savedAt:now+1}], ['expired',{...valid,savedAt:now-RESULT_TTL_MS-1}],
    ['items not array',{...valid,items:{}}], ['missing page info',{...valid,pageInfo:null}]
])('rejects %s',(_,record)=>{
    writeSession(key,record);
    expect(readResults(key,valid.requestKey,now)).toBeNull();
});
// The TTL uses >=, so a cache exactly 15 minutes old is expired.
test.each([[0,true],[1,true],[RESULT_TTL_MS-1,true],[RESULT_TTL_MS,false],[RESULT_TTL_MS+1,false]])('cache age %i ms; usable=%s',(age,usable)=>{
    const record={...valid,savedAt:now-age};
    writeSession(key,record);
    expect(readResults(key,valid.requestKey,now)).toEqual(usable?record:null);
});
