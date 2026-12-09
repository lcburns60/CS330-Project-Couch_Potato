/**
 * titlePrices.js — Frontend title pricing API.
 *
 * Provides React pages and components with a shared helper for requesting a
 * title's price options from the application's backend.
 *
 * Public API:
 *   getTitlePrices - Retrieves pricing information by TMDB ID and media type.
 *
 * Endpoint: GET /api/title-prices/:mediaType/:id
 * Configuration: VITE_API_BASE supplies the backend base URL.
 * Authentication: Browser-managed credentials are included in the request.
 * Media types: This endpoint expects "movie" or "show", not "tv".
 */

// Normalize the backend URL before appending the pricing endpoint.
const API_BASE_URL = import.meta.env.VITE_API_BASE.replace(/\/$/, "");

/**
 * Fetches available pricing information for a title identified by its TMDB ID.
 *
 * @param {number|string} tmdbId Positive safe integer or a string convertible to one.
 * @param {"movie"|"show"} mediaType Media type accepted by the pricing endpoint.
 * @param {Object} [options={}] Optional request settings.
 * @param {AbortSignal} [options.signal] Signal used to cancel the request.
 * @returns {Promise<*>} JSON pricing data returned by the backend.
 * @throws {TypeError} If the ID or media type is invalid.
 * @throws {Error} If fetching, the HTTP response, or JSON parsing fails.
 */
export async function getTitlePrices(tmdbId, mediaType, {signal} = {}) {
    // Normalize the ID and reject invalid input before making a network request.
    const id = Number(tmdbId);
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new TypeError("tmdbId must be a positive integer");
    }
    if (!["movie", "show"].includes(mediaType)) {
        throw new TypeError('mediaType must be "movie" or "show"');
    }

    // Use the backend endpoint with session credentials and optional cancellation.
    const response = await fetch(`${API_BASE_URL}/api/title-prices/${mediaType}/${id}`, {
        credentials: "include",
        signal
    });
    // Reject unsuccessful HTTP responses instead of returning them as pricing data.
    if (!response.ok) {
        throw new Error(`Failed to load title prices (HTTP ${response.status})`);
    }
    return response.json();
}
