/**
 * Resolves US streaming availability and pricing for a TMDB movie or show.
 *
 * Pricing source precedence:
 * - TMDB determines which providers offer a title.
 * - SG supplies subscription plan prices.
 * - Watchmode (WM) supplies rental and purchase prices, along with
 *   subscription prices where applicable SG pricing is unavailable.
 *
 * Watchmode is only contacted when required pricing information lacks
 * a recent successful cache snapshot.
 */

import {WatchmodeClient} from "@watchmode/api-client";

import config from "../config/env.js";
import pool from "../config/database.js";
import {getTmdbProviderIds} from "./tmdbProviders.js";
import {normalizeWatchmodeSource} from "./watchmodeSourceNormalizer.js";

// Pricing and availability are restricted to the US market.
const REGION = "US";

// Refresh required Watchmode data after seven days.
const FRESH_MS = 7 * 24 * 60 * 60 * 1000;

// Retain usable fallback snapshots for up to 29 days.
const MAX_USABLE_MS = 29 * 24 * 60 * 60 * 1000;

// Wait 30 minutes before retrying a failed Watchmode request.
const ERROR_RETRY_MS = 30 * 60 * 1000;

// Fixed database table names for each supported Watchmode offer type.
// These names are never derived from user input.
const WM_TABLES = {
    sub: "wm_sub_prices",
    rent: "wm_rent_prices",
    buy: "wm_buy_prices"
};

/**
 * Converts an identifier to a positive safe integer.
 *
 * @param {number|string} value - Identifier to validate.
 * @param {string} label - Identifier name used in error messages.
 * @returns {number} Validated identifier.
 * @throws {TypeError} If the converted value is not a positive safe integer.
 */
function positiveInt(value, label) {
    const number = Number(value);

    if (!Number.isSafeInteger(number) || number <= 0) {
        throw new TypeError(`${label} must be a positive safe integer`);
    }

    return number;
}

/**
 * Converts a SQL date or Date object to a Unix timestamp in milliseconds.
 *
 * SQL date strings without a UTC suffix are interpreted as UTC.
 *
 * @param {Date|string|null|undefined} sqlDate - Stored timestamp.
 * @returns {number|null} Timestamp, or null for missing or unparseable strings.
 */
function utcMillis(sqlDate) {
    if (!sqlDate) return null;
    if (sqlDate instanceof Date) return sqlDate.getTime();

    const formatted = String(sqlDate).replace(" ", "T");
    const timestamp = Date.parse(
        formatted.endsWith("Z") ? formatted : `${formatted}Z`
    );

    return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Measures the age of the last successful Watchmode snapshot.
 *
 * Failed refresh attempts do not reset the age of previously cached data.
 *
 * @param {object|null} fetchRow - Watchmode fetch metadata row.
 * @returns {number} Age in milliseconds, or Infinity when no successful
 *     fetch is recorded.
 */
function snapshotAgeMs(fetchRow) {
    const lastSuccess = utcMillis(fetchRow?.last_success_at);

    return lastSuccess === null
        ? Infinity
        : Math.max(0, Date.now() - lastSuccess);
}

/**
 * Checks whether a successful snapshot is within the refresh threshold.
 *
 * @param {object|null} fetchRow - Watchmode fetch metadata row.
 * @returns {boolean} Whether the snapshot is at most seven days old.
 */
function snapshotIsFresh(fetchRow) {
    return snapshotAgeMs(fetchRow) <= FRESH_MS;
}

/**
 * Checks whether cached offers may still be returned to callers.
 *
 * A snapshot can be stale enough to require a refresh while remaining
 * usable as fallback data if the refresh fails.
 *
 * @param {object|null} fetchRow - Watchmode fetch metadata row.
 * @returns {boolean} Whether the snapshot is at most 29 days old.
 */
function snapshotIsUsable(fetchRow) {
    return snapshotAgeMs(fetchRow) <= MAX_USABLE_MS;
}

/**
 * Checks whether a failed refresh is still within its retry cooldown.
 *
 * Prevents repeated requests to Watchmode following an API failure.
 *
 * @param {object|null} fetchRow - Watchmode fetch metadata row.
 * @returns {boolean} Whether another API attempt should be deferred.
 */
function failedRecently(fetchRow) {
    const lastAttempt = utcMillis(fetchRow?.last_attempt_at);

    return (
        fetchRow?.fetch_status === "failed" &&
        lastAttempt !== null &&
        Date.now() - lastAttempt < ERROR_RETRY_MS
    );
}

/**
 * Groups TMDB availability by provider and translates offer categories
 * into the internal offer types used by the pricing service.
 *
 * Providers appearing in multiple categories are combined into a single
 * entry containing all applicable offer types.
 *
 * @param {object} result - Provider lookup result from the TMDB service.
 * @returns {Map<number, object>} Providers indexed by TMDB provider ID,
 *     including provider metadata and required offer types.
 * @throws {Error} If a provider category or identifier is invalid.
 */
function parseTmdbProviders(result) {
    const categories = {
        flatrate: "sub",
        rent: "rent",
        buy: "buy"
    };

    const providers = new Map();

    for (const [tmdbCategory, offerType] of Object.entries(categories)) {
        const entries = result.providersByType?.[tmdbCategory] ?? [];

        if (!Array.isArray(entries)) {
            throw new Error(
                `TMDB ${tmdbCategory} providers must be an array`
            );
        }

        for (const item of entries) {
            const id = positiveInt(
                typeof item === "object" && item !== null
                    ? (item.provider_id ?? item.providerId ?? item.id)
                    : item,
                "TMDB provider ID"
            );

            const name =
                typeof item === "object" && item !== null
                    ? (
                        item.provider_name ??
                        item.providerName ??
                        item.name ??
                        null
                    )
                    : null;

            // The TMDB service provides providerDetailsById in addition
            // to numeric provider arrays, preserving compatibility with
            // callers that use the older response format.
            const details = result.providerDetailsById?.[id] ?? null;

            const tmdbName =
                name ??
                details?.providerName ??
                details?.provider_name ??
                null;

            const logoPath =
                details?.logoPath ??
                details?.logo_path ??
                null;

            // Reuse an existing provider entry if the same provider
            // appears under multiple offer categories.
            const entry = providers.get(id) ?? {
                tmdbProviderId: id,
                providerName: tmdbName,
                logoPath: logoPath,
                requiredTypes: new Set()
            };

            if (!entry.providerName && tmdbName) {
                entry.providerName = tmdbName;
            }

            if (!entry.logoPath && logoPath) {
                entry.logoPath = logoPath;
            }

            entry.requiredTypes.add(offerType);
            providers.set(id, entry);
        }
    }

    return providers;
}

/**
 * Builds SQL parameter placeholders for an IN clause.
 *
 * Values are bound separately through parameterized database queries
 * rather than inserted directly into the SQL statement.
 *
 * Callers must handle empty arrays before constructing the query.
 *
 * @param {number[]} ids - Values to bind to the query.
 * @returns {string} Comma-separated question-mark placeholders.
 */
function inClause(ids) {
    return ids.map(() => "?").join(",");
}

/**
 * Loads external provider mappings for the supplied TMDB providers.
 *
 * Provider mappings allow the pricing service to associate TMDB
 * providers with their corresponding SG services and Watchmode sources.
 *
 * @param {number[]} ids - TMDB provider IDs.
 * @returns {Promise<object[]>} Matching provider_id_map rows.
 */
async function getProviderMappings(ids) {
    if (ids.length === 0) return [];

    const [rows] = await pool.execute(
        `SELECT tmdb_provider_id, tmdb_provider_name, source_system,
            external_provider_id, external_provider_name,
            wm_host_source_id, relationship_type, confidence
       FROM provider_id_map
      WHERE tmdb_provider_id IN (${inClause(ids)})`,
        ids
    );

    return rows;
}

/**
 * Loads subscription plans for distinct mapped SG services.
 *
 * Service IDs are deduplicated before querying the database. Returned
 * plans are grouped by service ID for efficient provider lookups.
 *
 * @param {object[]} mappings - External provider mapping rows.
 * @returns {Promise<Map<number, object[]>>} Subscription plans grouped
 *     by SG service ID.
 */
async function getSgPlans(mappings) {
    const ids = [
        ...new Set(
            mappings
                .filter((m) => m.source_system === "SG")
                .map((m) => Number(m.external_provider_id))
        )
    ];

    if (ids.length === 0) return new Map();

    const [rows] = await pool.execute(
        `SELECT plan_price_id, sg_service_id, service_name, plan_name, price,
            currency, billing_interval_unit, monthly_equivalent,
            verification_status, price_checked_date, source_url, service_url
       FROM sg_plan_prices
      WHERE sg_service_id IN (${inClause(ids)})`,
        ids
    );

    const byServiceId = new Map();

    for (const row of rows) {
        const id = Number(row.sg_service_id);

        if (!byServiceId.has(id)) {
            byServiceId.set(id, []);
        }

        byServiceId.get(id).push(row);
    }

    return byServiceId;
}

/**
 * Resolves a TMDB title to its stored Watchmode identifier.
 *
 * Both the title ID and media type are required because TMDB movie and
 * television identifiers belong to separate namespaces.
 *
 * @param {number} tmdbId - TMDB title ID.
 * @param {string} mediaType - Movie or show category.
 * @returns {Promise<number|null>} Mapped Watchmode ID, or null if absent.
 * @throws {Error} If multiple mappings exist or the stored ID is invalid.
 */
async function getWatchmodeTitleId(tmdbId, mediaType) {
    const [rows] = await pool.execute(
        `SELECT watchmode_id FROM wm_title_id_map
      WHERE tmdb_id = ? AND tmdb_media_type = ? LIMIT 2`,
        [tmdbId, mediaType]
    );

    if (rows.length > 1) {
        throw new Error(
            `Multiple Watchmode titles for TMDB ${mediaType} ${tmdbId}`
        );
    }

    return rows.length
        ? positiveInt(rows[0].watchmode_id, "Watchmode ID")
        : null;
}

/**
 * Retrieves US Watchmode fetch metadata.
 *
 * Accepts either the shared database pool or a dedicated connection,
 * allowing the same lookup to be performed inside a locked session.
 *
 * @param {object} db - MySQL pool or connection.
 * @param {number} watchmodeId - Watchmode title ID.
 * @returns {Promise<object|null>} Fetch metadata, or null if absent.
 */
async function getFetchRow(db, watchmodeId) {
    const [rows] = await db.execute(
        `SELECT watchmode_id, region, last_attempt_at, last_success_at,
            fetch_status, source_count, sub_count, rent_count, buy_count
       FROM wm_title_fetches WHERE watchmode_id = ? AND region = ?`,
        [watchmodeId, REGION]
    );

    return rows[0] ?? null;
}

/**
 * Reads cached US subscription, rental, and purchase offers.
 *
 * The three pricing tables are queried concurrently to reduce lookup
 * latency.
 *
 * This function does not validate cache age. The caller is responsible
 * for determining whether the cached snapshot remains usable.
 *
 * @param {number} watchmodeId - Watchmode title ID.
 * @returns {Promise<object>} Offer rows grouped under sub, rent, and buy.
 */
async function getCachedOffers(watchmodeId) {
    const entries = await Promise.all(
        Object.entries(WM_TABLES).map(async ([type, table]) => {
            const [rows] = await pool.execute(
                `SELECT wm_source_id, source_name, offer_format, price, currency,
                raw_price, web_url, fetched_at
           FROM ${table}
          WHERE watchmode_id = ? AND region = ?`,
                [watchmodeId, REGION]
            );

            return [type, rows];
        })
    );

    return Object.fromEntries(entries);
}

/**
 * Atomically replaces a title's US Watchmode pricing snapshot.
 *
 * Existing offers are removed and replaced with newly retrieved offers
 * within a single database transaction. Fetch metadata is updated as
 * part of the same transaction.
 *
 * If any operation fails, the transaction is rolled back to preserve
 * the previous complete snapshot.
 *
 * @param {object} conn - Dedicated MySQL connection.
 * @param {number} watchmodeId - Watchmode title ID.
 * @param {object[]} normalized - Normalized Watchmode source records.
 * @returns {Promise<object>} Inserted offer counts grouped by type.
 * @throws {Error} If a database operation fails.
 */
async function replaceAllWatchmodeOffers(conn, watchmodeId, normalized) {
    await conn.beginTransaction();

    try {
        // Remove all previous offers for this title and region so
        // discontinued offers are not retained in the new snapshot.
        for (const table of Object.values(WM_TABLES)) {
            await conn.execute(
                `DELETE FROM ${table} WHERE watchmode_id = ? AND region = ?`,
                [watchmodeId, REGION]
            );
        }

        const counts = {
            sub: 0,
            rent: 0,
            buy: 0
        };

        // Store each supported offer in its corresponding pricing table.
        for (const source of normalized) {
            if (!(source.type in WM_TABLES)) continue;

            const table = WM_TABLES[source.type];

            await conn.execute(
                `INSERT INTO ${table}
          (watchmode_id, wm_source_id, source_name, region, offer_type,
           offer_format, price, raw_price, currency, web_url,
           raw_source, fetched_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP())`,
                [
                    watchmodeId,
                    source.wmSourceId,
                    source.sourceName,
                    REGION,
                    source.type,
                    source.format,
                    source.price,
                    source.rawPrice,
                    source.currency,
                    source.webUrl,
                    source.rawSource
                ]
            );

            counts[source.type]++;
        }

        // Record a successful snapshot, including snapshots containing
        // no offers, so empty API results do not trigger repeated requests.
        await conn.execute(
            `INSERT INTO wm_title_fetches
        (watchmode_id, region, last_attempt_at, last_success_at,
         fetch_status, source_count, sub_count, rent_count, buy_count, error_message)
       VALUES (?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), 'success', ?, ?, ?, ?, NULL)
       ON DUPLICATE KEY UPDATE
         last_attempt_at = UTC_TIMESTAMP(),
         last_success_at = UTC_TIMESTAMP(),
         fetch_status = 'success',
         source_count = VALUES(source_count),
         sub_count = VALUES(sub_count),
         rent_count = VALUES(rent_count),
         buy_count = VALUES(buy_count),
         error_message = NULL`,
            [
                watchmodeId,
                REGION,
                normalized.length,
                counts.sub,
                counts.rent,
                counts.buy
            ]
        );

        await conn.commit();

        return counts;
    } catch (error) {
        await conn.rollback();
        throw error;
    }
}

/**
 * Refreshes a title's Watchmode snapshot when necessary.
 *
 * A nonblocking MySQL named lock prevents simultaneous backend workers
 * from issuing duplicate Watchmode requests for the same title and region.
 *
 * Fresh snapshots and recent failures skip external requests to conserve
 * the Watchmode API quota.
 *
 * Failed refreshes retain previously cached offers and record failure
 * metadata for subsequent retry decisions.
 *
 * @param {number} watchmodeId - Watchmode title ID.
 * @returns {Promise<object>} Refresh status, API-call flag, and offer
 *     counts or error details when applicable.
 * @throws {Error} If a database connection cannot be acquired.
 */
async function refreshWatchmodeIfNeeded(watchmodeId) {
    const conn = await pool.getConnection();
    const lockName = `wm-price:${REGION}:${watchmodeId}`;

    let lockAcquired = false;
    let apiCalled = false;

    try {
        // A zero-second lock timeout allows concurrent callers to
        // continue immediately rather than waiting for a refresh.
        const [lockRows] = await conn.execute(
            "SELECT GET_LOCK(?, 0) AS acquired",
            [lockName]
        );

        lockAcquired = Number(lockRows[0]?.acquired) === 1;

        if (!lockAcquired) {
            return {
                apiCalled: false,
                status: "refresh_in_progress"
            };
        }

        // Recheck the cache after acquiring the lock because another
        // worker may have refreshed it since the initial lookup.
        const state = await getFetchRow(conn, watchmodeId);

        if (snapshotIsFresh(state)) {
            return {
                apiCalled: false,
                status: "already_fresh"
            };
        }

        if (failedRecently(state)) {
            return {
                apiCalled: false,
                status: "retry_cooldown"
            };
        }

        // Record the attempt before contacting the external API.
        await conn.execute(
            `INSERT INTO wm_title_fetches
         (watchmode_id, region, last_attempt_at, fetch_status)
       VALUES (?, ?, UTC_TIMESTAMP(), 'never')
       ON DUPLICATE KEY UPDATE last_attempt_at = UTC_TIMESTAMP()`,
            [watchmodeId, REGION]
        );

        // The Watchmode API key is loaded and validated during backend
        // initialization by config/env.js.
        const client = new WatchmodeClient({
            apiKey: config.apiKeys.watchmode,
            timeoutMs: 15_000
        });

        apiCalled = true;

        const result = await client.title.getSources(
            String(watchmodeId),
            {
                regions: REGION
            }
        );

        // Reject unsuccessful or unexpected API responses before
        // modifying the existing cache snapshot.
        if (!result.response.ok) {
            throw new Error(
                `Watchmode returned HTTP ${result.response.status}`
            );
        }

        if (!Array.isArray(result.data)) {
            throw new Error(
                "Watchmode returned a non-array sources response"
            );
        }

        // Normalize the external response into the internal pricing
        // format and discard sources outside the supported region.
        const normalized = result.data
            .map(normalizeWatchmodeSource)
            .filter((row) => row.region === REGION);

        const counts = await replaceAllWatchmodeOffers(
            conn,
            watchmodeId,
            normalized
        );

        return {
            apiCalled: true,
            status: "refreshed",
            sourceCount: normalized.length,
            counts
        };
    } catch (error) {
        // Record the failed attempt without replacing the previous
        // successful cache snapshot or its last_success_at timestamp.
        try {
            await conn.execute(
                `INSERT INTO wm_title_fetches
          (watchmode_id, region, last_attempt_at, fetch_status, error_message)
         VALUES (?, ?, UTC_TIMESTAMP(), 'failed', ?)
         ON DUPLICATE KEY UPDATE
           last_attempt_at = UTC_TIMESTAMP(),
           fetch_status = 'failed',
           error_message = VALUES(error_message)`,
                [
                    watchmodeId,
                    REGION,
                    String(error.message).slice(0, 1000)
                ]
            );
        } catch {
            // Preserve the original error if recording the failure
            // also fails.
        }

        return {
            apiCalled,
            status: "failed",
            error: String(error.message)
        };
    } finally {
        // Release the session-specific named lock before returning
        // the dedicated connection to the database pool.
        if (lockAcquired) {
            try {
                await conn.execute(
                    "SELECT RELEASE_LOCK(?)",
                    [lockName]
                );
            } catch {
                // Best-effort lock release; continue returning the
                // connection to the pool.
            }
        }

        conn.release();
    }
}

/**
 * Converts mapped SG plans into subscription pricing options.
 *
 * Duplicate plans are removed using their service and plan identifiers.
 * Channel and bundle relationships retain distinct applicability labels
 * to avoid presenting standalone subscription prices as verified channel
 * or bundle prices.
 *
 * @param {object[]} sgMappings - SG mappings for one TMDB provider.
 * @param {Map<number, object[]>} sgPlans - Plans indexed by SG service ID.
 * @returns {object[]} Subscription options, including unknown prices.
 */
function sgOptionsForProvider(sgMappings, sgPlans) {
    const options = [];
    const seen = new Set();

    for (const mapping of sgMappings) {
        const plans =
            sgPlans.get(Number(mapping.external_provider_id)) ?? [];

        for (const plan of plans) {
            const key =
                `${mapping.external_provider_id}:${plan.plan_price_id}`;

            if (seen.has(key)) continue;

            seen.add(key);

            const relationship = mapping.relationship_type;

            options.push({
                type: "sub",
                priceSource: "SG",
                sgServiceId: Number(plan.sg_service_id),
                serviceName: plan.service_name,
                planName: plan.plan_name,
                price: plan.price === null
                    ? null
                    : Number(plan.price),
                priceStatus: plan.price === null
                    ? "unknown"
                    : "known",
                currency: plan.currency,
                billingInterval: plan.billing_interval_unit,
                monthlyEquivalent:
                    plan.monthly_equivalent === null
                        ? null
                        : Number(plan.monthly_equivalent),
                verificationStatus: plan.verification_status,
                priceCheckedDate: plan.price_checked_date,
                sourceUrl: plan.source_url,
                serviceUrl: plan.service_url,
                relationshipType: relationship,
                priceApplicability:
                    relationship === "channel_route"
                        ? "standalone_price_not_verified_for_channel"
                        : relationship === "bundle_component"
                          ? "bundle_option"
                          : "service_plan"
            });
        }
    }

    return options;
}

/**
 * Converts matching cached Watchmode offers into pricing options.
 *
 * Offers are matched using exact external source IDs rather than
 * provider names. Duplicate offers are removed using their source ID,
 * format, price, and URL.
 *
 * Unknown prices and billing intervals are preserved rather than
 * assigning unsupported values.
 *
 * @param {string} type - Offer type: sub, rent, or buy.
 * @param {object[]} wmMappings - Watchmode mappings for one TMDB provider.
 * @param {object} wmOffers - Cached offers grouped by type.
 * @param {string} mediaType - Movie or show category.
 * @returns {object[]} Matching Watchmode pricing options.
 */
function wmOptionsForProvider(type, wmMappings, wmOffers, mediaType) {
    const sourceIds = new Set(
        wmMappings.map((m) => Number(m.external_provider_id))
    );

    const results = [];
    const seen = new Set();

    for (const offer of wmOffers[type] ?? []) {
        if (!sourceIds.has(Number(offer.wm_source_id))) continue;

        const key =
            `${offer.wm_source_id}:${offer.offer_format ?? ""}:${offer.price ?? ""}:${offer.web_url ?? ""}`;

        if (seen.has(key)) continue;

        seen.add(key);

        results.push({
            type,
            priceSource: "WM",
            wmSourceId: Number(offer.wm_source_id),
            sourceName: offer.source_name,
            planName: null,
            price: offer.price === null
                ? null
                : Number(offer.price),
            priceStatus: offer.price === null
                ? "unknown"
                : "known",
            currency: offer.currency,
            format: offer.offer_format,

            // Watchmode subscription prices do not establish whether
            // the billing interval is monthly or annual.
            billingInterval: null,

            // A television rental or purchase price may refer to an
            // episode or season rather than the entire show.
            priceScope:
                type === "sub"
                    ? "unspecified"
                    : mediaType === "movie"
                      ? "movie"
                      : "unspecified_tv_unit",

            webUrl: offer.web_url,
            fetchedAt: offer.fetched_at
        });
    }

    return results;
}

/**
 * Resolves US streaming availability and pricing for a TMDB title.
 *
 * TMDB determines provider availability. Applicable SG subscription
 * prices take precedence, while Watchmode supplies rental, purchase,
 * and otherwise unavailable subscription pricing.
 *
 * Watchmode requests are minimized through database-backed caching,
 * refresh thresholds, retry cooldowns, and concurrency protection.
 *
 * Missing provider mappings, title mappings, and pricing information
 * are reported to the caller rather than assigning unsupported prices.
 *
 * @param {number|string} tmdbId - Positive TMDB title identifier.
 * @param {"movie"|"show"} mediaType - Media category used by this service.
 * @returns {Promise<object>} Title metadata, provider pricing options,
 *     unresolved offer types, Watchmode cache status, and warnings.
 * @throws {TypeError} If the title ID or media type is invalid.
 * @throws {Error} If required provider or database operations fail.
 */
export async function getTitlePrices(tmdbId, mediaType) {
    tmdbId = positiveInt(tmdbId, "TMDB ID");

    if (!["movie", "show"].includes(mediaType)) {
        throw new TypeError(
            'mediaType must be "movie" or "show"'
        );
    }

    // Retrieve title availability from TMDB, which determines the
    // providers and offer types eligible for pricing.
    const tmdb = await getTmdbProviderIds(tmdbId, mediaType);
    const providers = parseTmdbProviders(tmdb);
    const ids = [...providers.keys()];
    const warnings = [];

    // No pricing lookups are necessary if TMDB reports no supported
    // providers for this title.
    if (ids.length === 0) {
        return {
            tmdbId,
            mediaType,
            region: REGION,
            providers: [],
            watchmode: {
                titleId: null,
                apiCalled: false,
                cacheStatus: "not_needed"
            },
            warnings
        };
    }

    // Associate each TMDB provider with its corresponding external
    // SG services and Watchmode sources.
    const mappings = await getProviderMappings(ids);
    const byTmdbProvider = new Map();

    for (const mapping of mappings) {
        const id = Number(mapping.tmdb_provider_id);

        if (!byTmdbProvider.has(id)) {
            byTmdbProvider.set(id, {
                SG: [],
                WM: []
            });
        }

        byTmdbProvider.get(id)[mapping.source_system]?.push(mapping);

        const provider = providers.get(id);

        // Use the stored provider name if TMDB did not supply one.
        if (provider && !provider.providerName) {
            provider.providerName = mapping.tmdb_provider_name;
        }
    }

    const sgPlans = await getSgPlans(mappings);
    const wmTitleId = await getWatchmodeTitleId(tmdbId, mediaType);

    let fetchState = wmTitleId
        ? await getFetchRow(pool, wmTitleId)
        : null;

    // Determine which available offer types actually require
    // Watchmode pricing information.
    const pendingTypes = new Set();

    for (const [id, provider] of providers) {
        const m = byTmdbProvider.get(id) ?? {
            SG: [],
            WM: []
        };

        // Watchmode offers cannot be reconciled without a corresponding
        // provider source ID.
        if (m.WM.length === 0) continue;

        for (const type of provider.requiredTypes) {
            // Rental and purchase prices are title-specific and require
            // Watchmode data.
            if (type !== "sub") {
                pendingTypes.add(type);
                continue;
            }

            const sg = sgOptionsForProvider(m.SG, sgPlans);

            // SG subscription pricing is applicable when a known price
            // exists and is not an unverified standalone channel price.
            const hasApplicableSg = sg.some(
                (option) =>
                    option.priceStatus === "known" &&
                    option.priceApplicability !==
                        "standalone_price_not_verified_for_channel"
            );

            if (!hasApplicableSg) {
                pendingTypes.add("sub");
            }
        }
    }

    let refresh = {
        apiCalled: false,
        status: "not_needed"
    };

    // Request Watchmode data only when it is required, a title mapping
    // exists, and the existing snapshot is not fresh.
    if (
        pendingTypes.size &&
        wmTitleId &&
        !snapshotIsFresh(fetchState)
    ) {
        refresh = await refreshWatchmodeIfNeeded(wmTitleId);

        // Reload fetch metadata to reflect the refresh result.
        fetchState = await getFetchRow(pool, wmTitleId);

        if (refresh.status === "failed") {
            warnings.push(
                `Watchmode fetch failed: ${refresh.error}`
            );
        }

        if (refresh.status === "refresh_in_progress") {
            warnings.push(
                "Watchmode refresh already in progress for this title; retry later for any missing prices."
            );
        }

        if (refresh.status === "retry_cooldown") {
            warnings.push(
                "Watchmode retry cooldown active after an earlier API failure."
            );
        }
    } else if (pendingTypes.size && !wmTitleId) {
        warnings.push(
            "This TMDB title has no Watchmode ID mapping; Watchmode lookup skipped."
        );
    }

    // Only use cache data from a successful fetch no older than 29 days.
    // The seven-day freshness threshold triggers refresh attempts, while
    // this longer threshold permits stale data as a temporary fallback.
    const wmOffers =
        wmTitleId && snapshotIsUsable(fetchState)
            ? await getCachedOffers(wmTitleId)
            : {
                sub: [],
                rent: [],
                buy: []
            };

    // Reconcile pricing information only for providers and offer types
    // reported as available by TMDB.
    const resultProviders = [];

    for (const [id, provider] of providers) {
        const m = byTmdbProvider.get(id) ?? {
            SG: [],
            WM: []
        };

        const options = [];
        const unresolved = [];

        for (const type of ["sub", "rent", "buy"]) {
            if (!provider.requiredTypes.has(type)) continue;

            // SG pricing applies exclusively to subscriptions.
            const sg = type === "sub"
                ? sgOptionsForProvider(m.SG, sgPlans)
                : [];

            options.push(...sg);

            const sgApplicable = sg.some(
                (o) =>
                    o.priceStatus === "known" &&
                    o.priceApplicability !==
                        "standalone_price_not_verified_for_channel"
            );

            // Applicable SG subscription prices take precedence over
            // Watchmode subscription prices.
            if (type === "sub" && sgApplicable) continue;

            const wm = wmOptionsForProvider(
                type,
                m.WM,
                wmOffers,
                mediaType
            );

            options.push(...wm);

            // Explain why an available offer type could not be resolved
            // instead of silently omitting its missing pricing data.
            if (!wm.length) {
                unresolved.push({
                    type,
                    reason: !m.WM.length
                        ? "no_wm_provider_mapping"
                        : !wmTitleId
                          ? "no_wm_title_mapping"
                          : snapshotIsFresh(fetchState)
                            ? "no_matching_wm_offer"
                            : "watchmode_data_missing_or_stale"
                });
            }
        }

        resultProviders.push({
            tmdbProviderId: id,
            providerName:
                provider.providerName ?? `TMDB provider ${id}`,

            // Logo paths come from the original TMDB watch/providers
            // response. No additional TMDB API request is required.
            logoPath: provider.logoPath ?? null,
            logoUrl: provider.logoPath
                ? `https://image.tmdb.org/t/p/w92${provider.logoPath}`
                : null,

            options,
            unresolved
        });
    }

    // Return resolved provider pricing together with cache diagnostics
    // and warnings that explain incomplete pricing information.
    return {
        tmdbId,
        mediaType,
        region: REGION,
        providers: resultProviders,
        watchmode: {
            titleId: wmTitleId,
            apiCalled: refresh.apiCalled,
            refreshStatus: refresh.status,
            cacheStatus: !wmTitleId
                ? "missing_title_id"
                : snapshotIsFresh(fetchState)
                  ? "fresh"
                  : snapshotIsUsable(fetchState)
                    ? "stale_but_usable"
                    : "missing_or_expired",
            lastSuccessAt: fetchState?.last_success_at ?? null
        },
        warnings
    };
}