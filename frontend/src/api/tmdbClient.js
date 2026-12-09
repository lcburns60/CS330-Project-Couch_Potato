/**
 * tmdbClient.js — Frontend client for the backend TMDB proxy.
 *
 * Provides a shared request helper for movie and television metadata from
 * The Movie Database (TMDB). Requests go through the application's backend,
 * which keeps TMDB authentication credentials out of browser code.
 *
 * Public API:
 *   tmdbRequest - Sends a GET request to a backend-proxied TMDB endpoint.
 *
 * Endpoint: GET /api/tmdb/:path (with optional query parameters).
 * Configuration: VITE_API_BASE supplies the backend base URL.
 * Authentication: Browser-managed credentials are included in the request.
 * Errors: Unsuccessful HTTP responses expose status and Retry-After metadata.
 */

// No TMDB token or key belongs in this file or any VITE_ variable.
const API_BASE_URL = import.meta.env.VITE_API_BASE.replace(/\/$/, "");
  
/**
 * Retrieves JSON data through the application's TMDB proxy.
 *
 * @param {string} path TMDB-relative endpoint without a leading slash (e.g. "movie/now_playing").
 * @param {Object} [params={}] Query parameters; nonempty values are converted to strings.
 * @param {Object} [options={}] Optional request settings.
 * @param {AbortSignal} [options.signal] Signal used to cancel the request.
 * @returns {Promise<*>} JSON data returned by the backend proxy.
 * @throws {Error} If fetching, the HTTP response, or JSON parsing fails.
 *     For unsuccessful HTTP responses, the error includes a numeric status and
 *     a retryAfter property containing the Retry-After header string or null.
 */
export async function tmdbRequest(path, params = {}, { signal } = {}) {
    // Encode query parameters, omitting undefined, null, and empty strings.
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        // Keep valid falsy values such as 0 and false.
        if (value !== undefined && value !== null && value !== "") {
            query.set(key, String(value));
        }
    }
    // Append a query string only when at least one parameter was supplied.
    const suffix = query.size ? `?${query}` : "";
    // Send the request to our backend proxy, never directly to TMDB.
    const response = await fetch(
    `${API_BASE_URL}/api/tmdb/${path}${suffix}`,
    {
        signal,
        credentials: "include"
    }
);
    if (!response.ok) {
        // Fall back to a status-based message when the error body is not valid JSON.
        const data = await response.json().catch(() => ({}));
        const error = new Error(data.error || `TMDB request failed: HTTP ${response.status}`);
        error.status = response.status;
        // Preserve the raw header for callers implementing retry or rate-limit handling.
        error.retryAfter = response.headers.get("Retry-After");
        throw error;
    }
    return response.json();
}
