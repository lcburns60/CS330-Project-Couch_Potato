/**
 * Resolve the US streaming price options for a TMDB movie or show.
 *
 * Precedence: TMDB says which providers offer a title; SG supplies
 * subscription plan prices; WM cached sources supply rent/buy and SG gaps.
 * Only call WM if required WM information lacks a recent successful snapshot.
 */
import {WatchmodeClient} from "@watchmode/api-client";

import pool from "../config/database.js";
import {getTmdbProviderIds} from "./tmdbProviders.js";
import {normalizeWatchmodeSource} from "./watchmodeSourceNormalizer.js";

const REGION = "US";
const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_USABLE_MS = 29 * 24 * 60 * 60 * 1000;
const ERROR_RETRY_MS = 30 * 60 * 1000;

const WM_TABLES = {
    sub: "wm_sub_prices",
    rent: "wm_rent_prices",
    buy: "wm_buy_prices"
};

function positiveInt(value, label) {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number <= 0) {
        throw new TypeError(`${label} must be a positive safe integer`);
    }
    return number;
}

function utcMillis(sqlDate) {
    if (!sqlDate) return null;
    if (sqlDate instanceof Date) return sqlDate.getTime();
    const formatted = String(sqlDate).replace(" ", "T");
    const timestamp = Date.parse(formatted.endsWith("Z") ? formatted : `${formatted}Z`);
    return Number.isFinite(timestamp) ? timestamp : null;
}

function snapshotAgeMs(fetchRow) {
    const lastSuccess = utcMillis(fetchRow?.last_success_at);
    return lastSuccess === null ? Infinity : Math.max(0, Date.now() - lastSuccess);
}

function snapshotIsFresh(fetchRow) {
    return snapshotAgeMs(fetchRow) <= FRESH_MS;
}

function snapshotIsUsable(fetchRow) {
    return snapshotAgeMs(fetchRow) <= MAX_USABLE_MS;
}

function failedRecently(fetchRow) {
    const lastAttempt = utcMillis(fetchRow?.last_attempt_at);
    return (
        fetchRow?.fetch_status === "failed" &&
        lastAttempt !== null &&
        Date.now() - lastAttempt < ERROR_RETRY_MS
    );
}

function parseTmdbProviders(result) {
    const categories = {flatrate: "sub", rent: "rent", buy: "buy"};
    const providers = new Map();

    for (const [tmdbCategory, offerType] of Object.entries(categories)) {
        const entries = result.providersByType?.[tmdbCategory] ?? [];
        if (!Array.isArray(entries)) {
            throw new Error(`TMDB ${tmdbCategory} providers must be an array`);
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
                    ? (item.provider_name ?? item.providerName ?? item.name ?? null)
                    : null;
            // The TMDB service returns providerDetailsById in addition to the
            // existing numeric provider arrays, so old callers stay compatible.
            const details = result.providerDetailsById?.[id] ?? null;
            const tmdbName = name ?? details?.providerName ?? details?.provider_name ?? null;
            const logoPath = details?.logoPath ?? details?.logo_path ?? null;
            const entry = providers.get(id) ?? {
                tmdbProviderId: id,
                providerName: tmdbName,
                logoPath: logoPath,
                requiredTypes: new Set()
            };
            if (!entry.providerName && tmdbName) entry.providerName = tmdbName;
            if (!entry.logoPath && logoPath) entry.logoPath = logoPath;
            entry.requiredTypes.add(offerType);
            providers.set(id, entry);
        }
    }
    return providers;
}

function inClause(ids) {
    return ids.map(() => "?").join(",");
}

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
        if (!byServiceId.has(id)) byServiceId.set(id, []);
        byServiceId.get(id).push(row);
    }
    return byServiceId;
}

async function getWatchmodeTitleId(tmdbId, mediaType) {
    const [rows] = await pool.execute(
        `SELECT watchmode_id FROM wm_title_id_map
      WHERE tmdb_id = ? AND tmdb_media_type = ? LIMIT 2`,
        [tmdbId, mediaType]
    );
    if (rows.length > 1) {
        throw new Error(`Multiple Watchmode titles for TMDB ${mediaType} ${tmdbId}`);
    }
    return rows.length ? positiveInt(rows[0].watchmode_id, "Watchmode ID") : null;
}

async function getFetchRow(db, watchmodeId) {
    const [rows] = await db.execute(
        `SELECT watchmode_id, region, last_attempt_at, last_success_at,
            fetch_status, source_count, sub_count, rent_count, buy_count
       FROM wm_title_fetches WHERE watchmode_id = ? AND region = ?`,
        [watchmodeId, REGION]
    );
    return rows[0] ?? null;
}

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

async function replaceAllWatchmodeOffers(conn, watchmodeId, normalized) {
    await conn.beginTransaction();
    try {
        for (const table of Object.values(WM_TABLES)) {
            await conn.execute(`DELETE FROM ${table} WHERE watchmode_id = ? AND region = ?`, [
                watchmodeId,
                REGION
            ]);
        }
        const counts = {sub: 0, rent: 0, buy: 0};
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
            [watchmodeId, REGION, normalized.length, counts.sub, counts.rent, counts.buy]
        );
        await conn.commit();
        return counts;
    } catch (error) {
        await conn.rollback();
        throw error;
    }
}

/** One fetch per Watchmode title even under simultaneous requests.
 * The MySQL named lock prevents duplicate API requests across server workers.
 */
async function refreshWatchmodeIfNeeded(watchmodeId) {
    const conn = await pool.getConnection();
    const lockName = `wm-price:${REGION}:${watchmodeId}`;
    let lockAcquired = false;
    let apiCalled = false;
    try {
        const [lockRows] = await conn.execute("SELECT GET_LOCK(?, 0) AS acquired", [lockName]);
        lockAcquired = Number(lockRows[0]?.acquired) === 1;
        if (!lockAcquired) {
            return {apiCalled: false, status: "refresh_in_progress"};
        }

        // Recheck after acquiring the lock; another worker may have fetched it.
        const state = await getFetchRow(conn, watchmodeId);
        if (snapshotIsFresh(state)) {
            return {apiCalled: false, status: "already_fresh"};
        }
        if (failedRecently(state)) {
            return {apiCalled: false, status: "retry_cooldown"};
        }
        if (!process.env.WATCHMODE_API_KEY) {
            return {apiCalled: false, status: "no_api_key"};
        }

        await conn.execute(
            `INSERT INTO wm_title_fetches
         (watchmode_id, region, last_attempt_at, fetch_status)
       VALUES (?, ?, UTC_TIMESTAMP(), 'never')
       ON DUPLICATE KEY UPDATE last_attempt_at = UTC_TIMESTAMP()`,
            [watchmodeId, REGION]
        );

        const client = new WatchmodeClient({
            apiKey: process.env.WATCHMODE_API_KEY,
            timeoutMs: 15_000
        });
        apiCalled = true;
        const result = await client.title.getSources(String(watchmodeId), {
            regions: REGION
        });
        if (!result.response.ok) {
            throw new Error(`Watchmode returned HTTP ${result.response.status}`);
        }
        if (!Array.isArray(result.data)) {
            throw new Error("Watchmode returned a non-array sources response");
        }
        const normalized = result.data
            .map(normalizeWatchmodeSource)
            .filter((row) => row.region === REGION);
        const counts = await replaceAllWatchmodeOffers(conn, watchmodeId, normalized);
        return {
            apiCalled: true,
            status: "refreshed",
            sourceCount: normalized.length,
            counts
        };
    } catch (error) {
        // Keep the previous complete cache snapshot if anything failed.
        try {
            await conn.execute(
                `INSERT INTO wm_title_fetches
          (watchmode_id, region, last_attempt_at, fetch_status, error_message)
         VALUES (?, ?, UTC_TIMESTAMP(), 'failed', ?)
         ON DUPLICATE KEY UPDATE
           last_attempt_at = UTC_TIMESTAMP(),
           fetch_status = 'failed',
           error_message = VALUES(error_message)`,
                [watchmodeId, REGION, String(error.message).slice(0, 1000)]
            );
        } catch {
            /* Preserve original error for caller. */
        }
        return {apiCalled, status: "failed", error: String(error.message)};
    } finally {
        if (lockAcquired) {
            try {
                await conn.execute("SELECT RELEASE_LOCK(?)", [lockName]);
            } catch {
                /* Releasing the session also drops the named lock. */
            }
        }
        conn.release();
    }
}

function sgOptionsForProvider(sgMappings, sgPlans) {
    const options = [];
    const seen = new Set();
    for (const mapping of sgMappings) {
        const plans = sgPlans.get(Number(mapping.external_provider_id)) ?? [];
        for (const plan of plans) {
            const key = `${mapping.external_provider_id}:${plan.plan_price_id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const relationship = mapping.relationship_type;
            options.push({
                type: "sub",
                priceSource: "SG",
                sgServiceId: Number(plan.sg_service_id),
                serviceName: plan.service_name,
                planName: plan.plan_name,
                price: plan.price === null ? null : Number(plan.price),
                priceStatus: plan.price === null ? "unknown" : "known",
                currency: plan.currency,
                billingInterval: plan.billing_interval_unit,
                monthlyEquivalent:
                    plan.monthly_equivalent === null ? null : Number(plan.monthly_equivalent),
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

function wmOptionsForProvider(type, wmMappings, wmOffers, mediaType) {
    const sourceIds = new Set(wmMappings.map((m) => Number(m.external_provider_id)));
    const results = [];
    const seen = new Set();
    for (const offer of wmOffers[type] ?? []) {
        if (!sourceIds.has(Number(offer.wm_source_id))) continue;
        const key = `${offer.wm_source_id}:${offer.offer_format ?? ""}:${offer.price ?? ""}:${offer.web_url ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
            type,
            priceSource: "WM",
            wmSourceId: Number(offer.wm_source_id),
            sourceName: offer.source_name,
            planName: null,
            price: offer.price === null ? null : Number(offer.price),
            priceStatus: offer.price === null ? "unknown" : "known",
            currency: offer.currency,
            format: offer.offer_format,
            // WM sub prices do not establish a monthly/annual billing interval.
            billingInterval: null,
            // A TV show's source price may refer to an episode or season.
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

export async function getTitlePrices(tmdbId, mediaType) {
    tmdbId = positiveInt(tmdbId, "TMDB ID");
    if (!["movie", "show"].includes(mediaType)) {
        throw new TypeError('mediaType must be "movie" or "show"');
    }

    const tmdb = await getTmdbProviderIds(tmdbId, mediaType);
    const providers = parseTmdbProviders(tmdb);
    const ids = [...providers.keys()];
    const warnings = [];

    if (ids.length === 0) {
        return {
            tmdbId,
            mediaType,
            region: REGION,
            providers: [],
            watchmode: {titleId: null, apiCalled: false, cacheStatus: "not_needed"},
            warnings
        };
    }

    const mappings = await getProviderMappings(ids);
    const byTmdbProvider = new Map();
    for (const mapping of mappings) {
        const id = Number(mapping.tmdb_provider_id);
        if (!byTmdbProvider.has(id)) byTmdbProvider.set(id, {SG: [], WM: []});
        byTmdbProvider.get(id)[mapping.source_system]?.push(mapping);
        const provider = providers.get(id);
        if (provider && !provider.providerName) provider.providerName = mapping.tmdb_provider_name;
    }

    const sgPlans = await getSgPlans(mappings);
    const wmTitleId = await getWatchmodeTitleId(tmdbId, mediaType);
    let fetchState = wmTitleId ? await getFetchRow(pool, wmTitleId) : null;
    const pendingTypes = new Set();

    for (const [id, provider] of providers) {
        const m = byTmdbProvider.get(id) ?? {SG: [], WM: []};
        if (m.WM.length === 0) continue; // Cannot reconcile WM offers without an exact source ID.

        for (const type of provider.requiredTypes) {
            if (type !== "sub") {
                pendingTypes.add(type); // Rent/buy needs a title-specific WM observation.
                continue;
            }
            const sg = sgOptionsForProvider(m.SG, sgPlans);
            const hasApplicableSg = sg.some(
                (option) =>
                    option.priceStatus === "known" &&
                    option.priceApplicability !== "standalone_price_not_verified_for_channel"
            );
            if (!hasApplicableSg) pendingTypes.add("sub");
        }
    }

    let refresh = {apiCalled: false, status: "not_needed"};
    if (pendingTypes.size && wmTitleId && !snapshotIsFresh(fetchState)) {
        refresh = await refreshWatchmodeIfNeeded(wmTitleId);
        fetchState = await getFetchRow(pool, wmTitleId);
        if (refresh.status === "failed") warnings.push(`Watchmode fetch failed: ${refresh.error}`);
        if (refresh.status === "refresh_in_progress") {
            warnings.push(
                "Watchmode refresh already in progress for this title; retry later for any missing prices."
            );
        }
        if (refresh.status === "retry_cooldown") {
            warnings.push("Watchmode retry cooldown active after an earlier API failure.");
        }
        if (refresh.status === "no_api_key") {
            warnings.push("Missing WATCHMODE_API_KEY; no Watchmode API call made.");
        }
    } else if (pendingTypes.size && !wmTitleId) {
        warnings.push("This TMDB title has no Watchmode ID mapping; Watchmode lookup skipped.");
    }

    // Use only cache data with a successful fetch no older than 29 days.
    // The softer 7-day threshold above triggers refresh when needed.
    const wmOffers =
        wmTitleId && snapshotIsUsable(fetchState)
            ? await getCachedOffers(wmTitleId)
            : {sub: [], rent: [], buy: []};

    const resultProviders = [];
    for (const [id, provider] of providers) {
        const m = byTmdbProvider.get(id) ?? {SG: [], WM: []};
        const options = [];
        const unresolved = [];

        for (const type of ["sub", "rent", "buy"]) {
            if (!provider.requiredTypes.has(type)) continue;

            const sg = type === "sub" ? sgOptionsForProvider(m.SG, sgPlans) : [];
            options.push(...sg);
            const sgApplicable = sg.some(
                (o) =>
                    o.priceStatus === "known" &&
                    o.priceApplicability !== "standalone_price_not_verified_for_channel"
            );
            if (type === "sub" && sgApplicable) continue; // SG wins.

            const wm = wmOptionsForProvider(type, m.WM, wmOffers, mediaType);
            options.push(...wm);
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
            providerName: provider.providerName ?? `TMDB provider ${id}`,
            // logo_path comes from the same TMDB watch/providers response. No
            // additional TMDB API request is required for the logo.
            logoPath: provider.logoPath ?? null,
            logoUrl: provider.logoPath
                ? `https://image.tmdb.org/t/p/w92${provider.logoPath}`
                : null,
            options,
            unresolved
        });
    }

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
