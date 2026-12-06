/**
 * TMDB US watch providers for one movie or television show.
 *
 * Backward compatible: providersByType still contains numeric IDs and
 * allProviderIds is still a deduplicated numeric array.
 * providerDetailsById contains the name and logo_path for each ID.
 * NEW: moved tmdb api call to tmdbApi.js and added error handling for invalid IDs and media types.
 *  tmdbApi.js controls all TMDB API calls and error handling, so this file is now only responsible for processing the data.  
 */
import { tmdbRequest } from "./tmdbApi.js";

const CATEGORIES = ["flatrate", "rent", "buy", "free", "ads"];

export async function getTmdbProviderIds(tmdbId, mediaType) {
  const id = Number(tmdbId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TypeError("TMDB ID must be a positive safe integer");
  }
  if (mediaType !== "movie" && mediaType !== "show") {
    throw new TypeError('mediaType must be "movie" or "show"');
  }

  const pathType = mediaType === "show" ? "tv" : "movie";
  const data = await tmdbRequest(`${pathType}/${id}/watch/providers`);
  const us = data?.results?.US ?? {};
  const providersByType = {};
  const providerDetailsById = {};
  const allProviderIds = new Set();

  for (const category of CATEGORIES) {
    const ids = new Set();
    for (const provider of (us[category] ?? [])) {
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
