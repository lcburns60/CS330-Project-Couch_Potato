// Session-only, best-effort storage. A blocked or full storage area must not
// prevent discovery from working. One settings record and one result record
// per route, rather than a growing history of every search.
export const RESULT_TTL_MS = 15 * 60 * 1000;
const prefix = 'discovery:v1:';
export function sessionKey(pathname, kind) {
    return `${prefix}${pathname}:${kind}`;
}
export function readSession(key) {
    try { return JSON.parse(globalThis.sessionStorage.getItem(key)); }
    catch { return null; }
}
export function writeSession(key, value) {
    try { globalThis.sessionStorage.setItem(key, JSON.stringify(value)); }
    catch { /* Discovery still works when storage is unavailable. */ }
}
export function removeSession(key) {
    try { globalThis.sessionStorage.removeItem(key); }
    catch { /* Best-effort cleanup. */ }
}
export function readResults(key, requestKey, now = Date.now()) {
    const cached = readSession(key);
    if (!cached || cached.requestKey !== requestKey ||
        !Number.isFinite(cached.savedAt) || now < cached.savedAt ||
        now - cached.savedAt >= RESULT_TTL_MS ||
        !Array.isArray(cached.items) || !cached.pageInfo) return null;
    return cached;
}
