import { getTmdbProviderIds } from "./services/tmdbProviders.js";

try {

    const result = await getTmdbProviderIds(
        3,       // Example TMDB ID
        "movie"
    );

    console.log("Provider IDs:", result.allProviderIds);

    console.log(
        "Subscription providers:",
        result.providersByType.flatrate
    );

    console.log(
        "Rental providers:",
        result.providersByType.rent
    );

    console.log(
        "Purchase providers:",
        result.providersByType.buy
    );

} catch (error) {
    console.error("Provider lookup failed:", error.message);
}