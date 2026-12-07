import "../config/env.js";
import { performance } from "node:perf_hooks";

const BASE_URL = "https://api.themoviedb.org/3/";
const REQUESTS_PER_SECOND = 40;
const MIN_INTERVAL_MS = 1000 / REQUESTS_PER_SECOND;
const MAX_PENDING = 200;
const MAX_IN_FLIGHT = 32;
const TIMEOUT_MS = 15_000;

export class TmdbError extends Error {
    constructor(status, message, retryAfter) {
        super(message);
        this.name = "TmdbError";
        this.status = status;
        this.retryAfter = retryAfter;
    }
}

// One queue for every caller in this Node process. A monotonic clock avoids
// problems if the system clock is adjusted. Space starts 25 ms apart.
const queue = [];
let inFlight = 0;
let nextStart = 0;
let pausedUntil = 0;
let timer;

function pump() {
    if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
    }
    if (!queue.length || inFlight >= MAX_IN_FLIGHT) return;
    const delay = Math.max(nextStart, pausedUntil) - performance.now();
    if (delay > 0) {
        timer = setTimeout(pump, Math.ceil(delay));
        return;
    }
    const { run, resolve, reject } = queue.shift();
    inFlight++;
    // run() begins fetch synchronously, before its first await.
    const result = run();
    nextStart = performance.now() + MIN_INTERVAL_MS;
    result.then(resolve, reject).finally(() => {
        inFlight--;
        pump();
    });
    pump();
}

function enqueue(run) {
    if (queue.length >= MAX_PENDING) {
        return Promise.reject(new TmdbError(503, "TMDB request queue is full", 1));
    }
    return new Promise((resolve, reject) => {
        queue.push({ run, resolve, reject });
        pump();
    });
}

// The path and allowed query keys are defined together. Add new endpoints here.
const listKeys = "language page";
const searchKeys = `${listKeys} query include_adult`;
const discoverKeys = `${listKeys} include_adult sort_by with_genres without_genres
    vote_average.gte vote_average.lte vote_count.gte vote_count.lte
    with_runtime.gte with_runtime.lte with_watch_providers without_watch_providers
    with_watch_monetization_types watch_region with_original_language with_origin_country
    with_keywords without_keywords with_companies without_companies`;
const movieDiscoverKeys = `${discoverKeys} certification certification.gte certification.lte
    certification_country include_video primary_release_year primary_release_date.gte
    primary_release_date.lte release_date.gte release_date.lte region year
    with_cast with_crew with_people with_release_type`;
const tvDiscoverKeys = `${discoverKeys} air_date.gte air_date.lte first_air_date_year
    first_air_date.gte first_air_date.lte include_null_first_air_dates screened_theatrically
    timezone with_networks with_status with_type`;
const commonExtras = "credits videos images recommendations similar reviews external_ids watch/providers keywords";
const rules = [
    [/^movie\/(top_rated|now_playing|popular|upcoming)$/, `${listKeys} region`],
    [/^tv\/(top_rated|popular|airing_today|on_the_air)$/, listKeys],
    [/^trending\/(all|movie|tv|person)\/(day|week)$/, listKeys],
    [/^search\/movie$/, `${searchKeys} primary_release_year year region`],
    [/^search\/tv$/, `${searchKeys} first_air_date_year year`],
    [/^search\/(multi|person)$/, searchKeys],
    [/^search\/(keyword|company)$/, "query page"],
    [/^discover\/movie$/, movieDiscoverKeys],
    [/^discover\/tv$/, tvDiscoverKeys],
    [/^movie\/[1-9]\d{0,9}$/, "language append_to_response include_image_language include_video_language", `${commonExtras} release_dates`],
    [/^tv\/[1-9]\d{0,9}$/, "language append_to_response include_image_language include_video_language", `${commonExtras} content_ratings aggregate_credits`],
    [/^(movie|tv)\/[1-9]\d{0,9}\/watch\/providers$/, ""],
    [/^(movie|tv)\/[1-9]\d{0,9}\/(credits|external_ids)$/, "language"],
    [/^(movie|tv)\/[1-9]\d{0,9}\/images$/, "language include_image_language"],
    [/^(movie|tv)\/[1-9]\d{0,9}\/videos$/, "language include_video_language"],
    [/^(movie|tv)\/[1-9]\d{0,9}\/(recommendations|similar|reviews)$/, listKeys],
    [/^movie\/[1-9]\d{0,9}\/release_dates$/, ""],
    [/^tv\/[1-9]\d{0,9}\/(content_ratings|aggregate_credits)$/, "language"],
    [/^genre\/(movie|tv)\/list$/, "language"],
    [/^watch\/providers\/(movie|tv)$/, "language watch_region"],
    [/^watch\/providers\/regions$/, "language"],
    [/^certification\/(movie|tv)\/list$/, ""],
    [/^configuration(\/(countries|jobs|languages|primary_translations|timezones))?$/, ""],
].map(([path, keys, extras = ""]) => ({
    path,
    keys: new Set(keys.split(/\s+/).filter(Boolean)),
    extras: new Set(extras.split(/\s+/).filter(Boolean)),
}));

function buildUrl(path, params) {
    if (typeof path !== "string" || /[^a-z0-9_/]/.test(path)) {
        throw new TmdbError(400, "Invalid TMDB endpoint");
    }
    const rule = rules.find(rule => rule.path.test(path));
    if (!rule) throw new TmdbError(400, "Unsupported TMDB endpoint");
    const url = new URL(path, BASE_URL);
    const seen = new Set();
    const entries = params instanceof URLSearchParams ? params : Object.entries(params);
    for (const [key, value] of entries) {
        if (!rule.keys.has(key) || seen.has(key)) {
            throw new TmdbError(400, `Unsupported or duplicate TMDB parameter: ${key}`);
        }
        seen.add(key);
        if (value === undefined || value === null || value === "") continue;
        if (!["string", "number", "boolean"].includes(typeof value) ||
            (typeof value === "number" && !Number.isFinite(value))) {
            throw new TmdbError(400, "TMDB parameters must be scalar values");
        }
        const str = String(value);
        if (str.length > 500) throw new TmdbError(400, "TMDB parameter is too long");
        if (key === "page" && (!/^\d+$/.test(str) || Number(str) < 1 || Number(str) > 500)) {
            throw new TmdbError(400, "Page must be an integer from 1 to 500");
        }
        if (key === "append_to_response" && !str.split(",").every(extra => rule.extras.has(extra))) {
            throw new TmdbError(400, "Unsupported append_to_response value");
        }
        url.searchParams.set(key, str);
    }
    if (path.startsWith("search/") && !url.searchParams.get("query")?.trim()) {
        throw new TmdbError(400, "Search requires a non-empty query");
    }
    return url;
}

function retryDelay(header) {
    if (header && /^\d+$/.test(header)) return Math.max(1, Number(header));
    const date = Date.parse(header ?? "");
    return Number.isFinite(date) ? Math.max(1, Math.ceil((date - Date.now()) / 1000)) : 1;
}

// Public service function: returns the original TMDB JSON, not a Response.
export async function tmdbRequest(path, params = {}) {
    const url = buildUrl(path, params);
    const token = process.env.TMDB_READ_ACCESS_TOKEN;
    if (!token) throw new TmdbError(500, "TMDB access token is not configured");

    return enqueue(async () => {
        try {
            const response = await fetch(url, {
                method: "GET",
                headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
                signal: AbortSignal.timeout(TIMEOUT_MS),
                redirect: "error",
            });
            if (response.status === 429) {
                const seconds = retryDelay(response.headers.get("Retry-After"));
                pausedUntil = Math.max(pausedUntil, performance.now() + seconds * 1000);
                pump();
                await response.body?.cancel();
                throw new TmdbError(429, "TMDB rate limit reached", seconds);
            }
            if (!response.ok) {
                await response.body?.cancel();
                // Do not expose upstream authentication failures to the browser as its own 401.
                const status = [400, 404, 422].includes(response.status) ? response.status : 502;
                throw new TmdbError(status, `TMDB request failed: HTTP ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            if (error instanceof TmdbError) throw error;
            if (error.name === "TimeoutError" || error.name === "AbortError") {
                throw new TmdbError(504, "TMDB request timed out");
            }
            throw new TmdbError(502, "TMDB request failed");
        }
    });
}
