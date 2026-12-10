/**
 * discoverySession.mjs
 *
 * Provides session-based storage utilities for discovery settings
 * and search results. Allows previously loaded results and filter
 * settings to be restored when revisiting a page.
 *
 * Storage is session-only and best-effort. A blocked, unavailable,
 * or full storage area must not prevent discovery from working.
 *
 * Maintains one settings record and one result record per route,
 * rather than a growing history of every search.
 *
 * Cached results expire after 15 minutes and must match the current
 * discovery request before they can be restored.
 */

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
    catch { /*Nada, Discovery still works when storage is unavailable. */ }
}

export function removeSession(key) {
    try { globalThis.sessionStorage.removeItem(key); }
    catch { /* Nada, Best-effort cleanup. */ }
}

/**
 * Retrieves and validates cached discovery results.
 *
 * Rejects cached results if they:
 *   - Do not exist or belong to a different discovery request.
 *   - Contain an invalid or future timestamp.
 *   - Have reached or exceeded the result cache lifetime.
 *   - Lack a valid results array or pagination information.
 *
 * The optional timestamp parameter allows cache expiration behavior
 * to be tested without relying on the system clock.
 *
 * @param {string} key - Session storage key for the cached results.
 * @param {string} requestKey - Serialized identifier of the current request.
 * @param {number} [now=Date.now()] - Current timestamp in milliseconds.
 * @returns {Object|null} Valid cached result snapshot containing requestKey,
 *     savedAt, items, and pageInfo, or null if validation fails.
 */
export function readResults(key, requestKey, now = Date.now()) {
    const cached = readSession(key);
    if (!cached || cached.requestKey !== requestKey ||
        !Number.isFinite(cached.savedAt) || now < cached.savedAt ||
        now - cached.savedAt >= RESULT_TTL_MS ||
        !Array.isArray(cached.items) || !cached.pageInfo) return null;
    return cached;
}