/** Normalize the actual Watchmode title.getSources() response.
 *  Never interpret a null price as $0 or a TV price as a full-series price.
 *  Preserve the full original record in rawSource for later reprocessing.
 */
export function normalizeWatchmodeSource(source) {
    if (!source || typeof source !== "object") {
        throw new Error("Invalid Watchmode source record");
    }
    const id = Number(source.source_id);
    const type = String(source.type ?? "").toLowerCase();
    const region = String(source.region ?? "").toUpperCase();

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error(`Bad Watchmode source_id: ${source.source_id}`);
    }
    if (!["sub", "rent", "buy", "free", "tve", "ads"].includes(type)) {
        throw new Error(`Unknown Watchmode offer type: ${type}`);
    }
    if (!/^[A-Z]{2}$/.test(region)) {
        throw new Error(`Invalid Watchmode region: ${region}`);
    }

    const rawPrice = source.price == null ? null : String(source.price);
    let numericPrice = null;
    // Accept a number or a simple numeric/$ string; never guess from prose.
    if (typeof source.price === "number" && Number.isFinite(source.price)) {
        numericPrice = source.price;
    } else if (
        typeof source.price === "string" &&
        /^\$?\d+(?:\.\d{1,2})?$/.test(source.price.trim())
    ) {
        numericPrice = Number(source.price.trim().replace("$", ""));
    }
    if (numericPrice !== null && (numericPrice < 0 || numericPrice > 99999999.99)) {
        throw new Error(`Out-of-range Watchmode price: ${rawPrice}`);
    }

    const optionalPositiveCount = (value) =>
        Number.isSafeInteger(value) && value >= 0 ? value : null;
    const url =
        typeof source.web_url === "string" && /^https?:\/\//i.test(source.web_url)
            ? source.web_url
            : null;

    return {
        wmSourceId: id,
        sourceName: String(source.name ?? "Unknown").slice(0, 200),
        type,
        region,
        format: source.format == null ? null : String(source.format).slice(0, 100),
        price: numericPrice === null ? null : numericPrice.toFixed(2),
        rawPrice: rawPrice?.slice(0, 100) ?? null,
        currency: numericPrice === null ? null : "USD", // US offer price in USD
        webUrl: url,
        seasons: optionalPositiveCount(source.seasons),
        episodes: optionalPositiveCount(source.episodes),
        rawSource: JSON.stringify(source)
    };
}
