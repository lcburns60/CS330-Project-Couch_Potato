/**
 * TMDB US watch providers for one movie or television show.
 *
 * Backward compatible: providersByType still contains numeric IDs and
 * allProviderIds is still a deduplicated numeric array.
 * NEW: providerDetailsById contains the name and logo_path for each ID.
 */
import "../config/env.js";

const TMDB_API_BASE = "https://api.themoviedb.org/3";
const CATEGORIES = ["flatrate", "rent", "buy", "free", "ads"];

export async function getTmdbProviderIds(tmdbId, mediaType) {
    const id = Number(tmdbId);
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new TypeError("TMDB ID must be a positive safe integer");
    }
    if (mediaType !== "movie" && mediaType !== "show") {
        throw new TypeError('mediaType must be "movie" or "show"');
    }

    const token = process.env.TMDB_READ_ACCESS_TOKEN;
    if (!token) {
        throw new Error("TMDB_READ_ACCESS_TOKEN is not configured");
    }

    const pathType = mediaType === "show" ? "tv" : "movie";
    const response = await fetch(`${TMDB_API_BASE}/${pathType}/${id}/watch/providers`, {
        headers: {Authorization: `Bearer ${token}`, Accept: "application/json"},
        signal: AbortSignal.timeout(15_000)
    });

    if (!response.ok) {
        throw new Error(`TMDB watch providers request failed: HTTP ${response.status}`);
    }

    const data = await response.json();
    const us = data?.results?.US ?? {};
    const providersByType = {};
    const providerDetailsById = {};
    const allProviderIds = new Set();

    for (const category of CATEGORIES) {
        const ids = new Set();
        for (const provider of us[category] ?? []) {
            const providerId = Number(provider?.provider_id);
            if (!Number.isSafeInteger(providerId) || providerId <= 0) continue;
            ids.add(providerId);
            allProviderIds.add(providerId);
            // Some providers appear in more than one TMDB category.
            // Prefer a non-null logo/name if an earlier category lacked one.
            const current = providerDetailsById[providerId] ?? {};
            providerDetailsById[providerId] = {
                providerName: current.providerName ?? provider.provider_name ?? null,
                logoPath: current.logoPath ?? provider.logo_path ?? null
            };
        }
        providersByType[category] = [...ids];
    }

    return {
        tmdbId: id,
        mediaType,
        providersByType,
        allProviderIds: [...allProviderIds],
        tmdbLink: us.link ?? null,
        providerDetailsById
    };
}
