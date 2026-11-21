// Shared API helper for React pages that need a title's price options.
const API_BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:5175").replace(/\/$/, "");

export async function getTitlePrices(tmdbId, mediaType, {signal} = {}) {
    const id = Number(tmdbId);
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new TypeError("tmdbId must be a positive integer");
    }
    if (!["movie", "show"].includes(mediaType)) {
        throw new TypeError('mediaType must be "movie" or "show"');
    }

    const response = await fetch(`${API_BASE_URL}/api/title-prices/${mediaType}/${id}`, {
        credentials: "include",
        signal
    });
    if (!response.ok) {
        throw new Error(`Failed to load title prices (HTTP ${response.status})`);
    }
    return response.json();
}
