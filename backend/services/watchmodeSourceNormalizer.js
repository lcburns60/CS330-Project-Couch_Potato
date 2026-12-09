/**
 * watchmodeSourceNormalizer.js
 *
 * Converts Watchmode title.getSources() records into a consistent
 * format for database storage and pricing retrieval.
 * 
 * Assumes US region pricing in USD, but preserves the original price representation
 * Preserves unknown prices, distinguishes individual offers from
 * full-series pricing, and retains the original source record
 * for future reprocessing.
 *
 * Exports:
 * - normalizeWatchmodeSource(source): Validate and normalize a source record.
 */

/**
 * Validates and normalizes an individual Watchmode source record.
 *
 * @param {Object} source - Original Watchmode source record.
 * @returns {Object} Normalized provider, pricing, and availability data.
 * @throws {Error} If the record contains invalid required fields or prices.
 */
export function normalizeWatchmodeSource(source) {
    if (!source || typeof source !== "object") {
        throw new Error("Invalid Watchmode source record");
    }

    // Standardize provider ID, offer type, and region.
    const id = Number(source.source_id);
    const type = String(source.type ?? "").toLowerCase();
    const region = String(source.region ?? "").toUpperCase();

    // Validate the provider identifier.
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error(`Bad Watchmode source_id: ${source.source_id}`);
    }

    // Restrict offers to recognized Watchmode availability types.
    if (!["sub", "rent", "buy", "free", "tve", "ads"].includes(type)) {
        throw new Error(`Unknown Watchmode offer type: ${type}`);
    }

    // Require a two-letter region code.
    if (!/^[A-Z]{2}$/.test(region)) {
        throw new Error(`Invalid Watchmode region: ${region}`);
    }


    // ------------------------------------------------------------
    // Price Normalization
    // ------------------------------------------------------------

    // Preserve the original price representation.
    // Missing prices must remain null rather than defaulting to zero.
    const rawPrice = source.price == null ? null : String(source.price);
    let numericPrice = null;

    // Accept finite numbers and simple numeric or dollar-prefixed
    // strings. Do not infer prices from descriptive text.
    if (
        typeof source.price === "number" &&
        Number.isFinite(source.price)
    ) {
        numericPrice = source.price;

    } else if (
        typeof source.price === "string" &&
        /^\$?\d+(?:\.\d{1,2})?$/.test(source.price.trim())
    ) {
        numericPrice = Number(source.price.trim().replace("$", ""));
    }

    // Reject prices outside the supported storage range.
    if (
        numericPrice !== null &&
        (numericPrice < 0 || numericPrice > 99999999.99)
    ) {
        throw new Error(`Out-of-range Watchmode price: ${rawPrice}`);
    }


    // ------------------------------------------------------------
    // Optional Source Information
    // ------------------------------------------------------------

    // Preserve valid season and episode counts, including zero.
    // Missing or invalid counts are represented as null.
    const optionalPositiveCount = (value) =>
        Number.isSafeInteger(value) && value >= 0 ? value : null;

    // Retain provider links only if they begin with HTTP or HTTPS.
    const url =
        typeof source.web_url === "string" &&
        /^https?:\/\//i.test(source.web_url)
            ? source.web_url
            : null;


    // ------------------------------------------------------------
    // Normalized Source Record
    // ------------------------------------------------------------

    return {
        wmSourceId: id,
        sourceName: String(source.name ?? "Unknown").slice(0, 200),
        type,
        region,
        format: source.format == null
            ? null
            : String(source.format).slice(0, 100),

        // Store known prices up to pennies.
        price: numericPrice === null ? null : numericPrice.toFixed(2),
        rawPrice: rawPrice?.slice(0, 100) ?? null,

        // The application assumes numeric offer prices are in USD.
        currency: numericPrice === null ? null : "USD",

        webUrl: url,

        // Preserve TV availability counts without assuming that
        // an offer's price applies to the entire series.
        seasons: optionalPositiveCount(source.seasons),
        episodes: optionalPositiveCount(source.episodes),

        // Retain the complete original record for debugging
        // and future reprocessing.
        rawSource: JSON.stringify(source)
    };
}