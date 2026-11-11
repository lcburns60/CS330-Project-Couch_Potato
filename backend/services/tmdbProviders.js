import '../config/env.js';
const TMDB_BASE_URL = "https://api.themoviedb.org/3";

// The website is US-only.
const REGION = "US";

/**
 * Fetches the US watch-provider information for a TMDB title.
 *
 * @param {number|string} tmdbId - TMDB movie or TV show ID.
 * @param {"movie"|"show"} mediaType - Type of TMDB title.
 *
 * @returns {Promise<object>} Provider information, grouped by availability.
 */
export async function getTmdbProviderIds(tmdbId, mediaType) {

    // Validate the TMDB ID.
    const id = Number(tmdbId);

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new TypeError("A valid positive TMDB ID is required.");
    }

    // Validate the media type.
    if (mediaType !== "movie" && mediaType !== "show") {
        throw new TypeError('mediaType must be either "movie" or "show".');
    }

    // Retrieve the TMDB access token loaded from your .env file.
    const accessToken = process.env.TMDB_READ_ACCESS_TOKEN;

    if (!accessToken) {
        throw new Error("TMDB_READ_ACCESS_TOKEN is missing from environment variables.");
    }

    // TMDB uses "tv" in its endpoint instead of "show".
    const endpointType = mediaType === "movie" ? "movie" : "tv";

    const url = `${TMDB_BASE_URL}/${endpointType}/${id}/watch/providers`;

    // Make the API request.
    const response = await fetch(url, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "application/json"
        }
    });

    // Parse the response.
    let data;

    try {
        data = await response.json();
    } catch {
        throw new Error("TMDB returned an invalid JSON response.");
    }

    // Handle unsuccessful API requests.
    if (!response.ok) {
        throw new Error(
            `TMDB API error (${response.status}): ${
                data.status_message || "Unknown error"
            }`
        );
    }

    // Retrieve US availability information.
    const usProviders = data.results?.[REGION] ?? {};

    // TMDB availability categories.
    const categories = [
        "flatrate",
        "rent",
        "buy",
        "free",
        "ads"
    ];

    // Organize providers by availability category.
    const providersByType = {};

    for (const category of categories) {

        const providers = Array.isArray(usProviders[category])
            ? usProviders[category]
            : [];

        providersByType[category] = providers.map(provider => ({
            providerId: provider.provider_id,
            providerName: provider.provider_name
        }));
    }

    // Collect unique provider IDs across all categories.
    const allProviderIds = [
        ...new Set(
            Object.values(providersByType)
                .flat()
                .map(provider => provider.providerId)
        )
    ];

    // Return the information for use by the calling component.
    return {
        tmdbId: id,
        mediaType,
        providersByType,
        allProviderIds,
        tmdbLink: usProviders.link ?? null
    };
}