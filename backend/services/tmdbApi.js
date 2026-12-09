/**
 * Centralized backend client for The Movie Database (TMDB) API.
 *
 * Provides a shared interface for authenticated TMDB requests while
 * enforcing endpoint restrictions, query parameter validation, request
 * rate limiting, concurrency limits, and request timeouts.
 *
 * All TMDB requests should pass through this service to maintain
 * consistent request behavior and prevent external API credentials
 * from being exposed to the frontend.
 */

import config from "../config/env.js";
import {performance} from "node:perf_hooks";

// -----------------------------------------------------------------------------
// Request configuration
// -----------------------------------------------------------------------------

const BASE_URL = "https://api.themoviedb.org/3/";

// Maximum rate at which this process attempts to start requests.
const REQUESTS_PER_SECOND = 40;
const MIN_INTERVAL_MS = 1000 / REQUESTS_PER_SECOND;

// Maximum number of requests waiting in the queue.
const MAX_PENDING = 200;

// Maximum number of simultaneously executing requests.
const MAX_IN_FLIGHT = 32;

// Maximum duration of an individual request after leaving the queue.
const TIMEOUT_MS = 15_000;


// -----------------------------------------------------------------------------
// Error handling
// -----------------------------------------------------------------------------

/**
 * Represents a failed or rejected TMDB request.
 *
 * Provides an HTTP status that backend route handlers can use when
 * constructing an error response. Rate-limit errors may also include
 * a recommended retry delay.
 */
export class TmdbError extends Error {
    /**
     * Creates a TMDB service error.
     *
     * @param {number} status 
     * @param {string} message 
     * @param {number} [retryAfter] - Recommended retry delay in seconds.
     */
    constructor(status, message, retryAfter) {
        super(message);

        this.name = "TmdbError";
        this.status = status;
        this.retryAfter = retryAfter;
    }
}


// -----------------------------------------------------------------------------
// Request scheduling and rate limiting
// -----------------------------------------------------------------------------

/*
 * All callers within this Node.js process share the same request queue.
 *
 * performance.now() provides a monotonic clock so adjustments to the
 * system clock do not interfere with request scheduling.
 */

const queue = [];

let inFlight = 0;       // Number of currently executing requests.
let nextStart = 0;      
let pausedUntil = 0;    
let timer;              // Scheduled invocation of the queue processor.

/**
 * Processes pending TMDB requests while enforcing scheduling limits.
 *
 * Starts the next queued request only when:
 * - A request is waiting in the queue.
 * - The maximum number of concurrent requests has not been reached.
 * - The minimum interval between request starts has elapsed.
 * - Any upstream rate-limit cooldown has expired.
 *
 * Schedules another invocation when a request cannot yet be started.
 * Completed requests release their concurrency slot and trigger
 * further queue processing.
 *
 * @returns {void}
 */
function pump() {
    // Cancel an existing timer before reevaluating the queue.
    if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
    }

    // Stop when there is no pending work or all concurrency slots
    // are currently occupied.
    if (!queue.length || inFlight >= MAX_IN_FLIGHT) {
        return;
    }

    // Respect both the normal request interval and any cooldown
    // imposed by an upstream HTTP 429 response.
    const delay =
        Math.max(nextStart, pausedUntil) - performance.now();

    if (delay > 0) {
        timer = setTimeout(pump, Math.ceil(delay));
        return;
    }

    // Remove the oldest pending request from the FIFO queue.
    const {run, resolve, reject} = queue.shift();

    inFlight++;

    // The asynchronous callback begins its fetch before reaching
    // its first await expression.
    const result = run();

    nextStart = performance.now() + MIN_INTERVAL_MS;

    // Forward the result to the original caller and release the
    // hold on the slot regardless of whether the request succeeds.
    result
        .then(resolve, reject)
        .finally(() => {
            inFlight--;
            pump();
        });

    // Schedule the next pending request if capacity remains.
    pump();
}

/**
 * Adds an asynchronous request to the shared TMDB request queue.
 *
 * Rejects new requests when the pending queue is full, preventing
 * an unlimited backlog from accumulating during periods of high
 * demand or upstream rate limiting.
 *
 * @template T
 * @param {() => Promise<T>} run - Asynchronous request operation.
 * @returns {Promise<T>} Result of the queued operation.
 * @throws {TmdbError} Through promise rejection if the queue is full
 *     or the queued operation fails.
 */
function enqueue(run) {
    if (queue.length >= MAX_PENDING) {
        return Promise.reject(
            new TmdbError(503, "TMDB request queue is full", 1)
        );
    }

    return new Promise((resolve, reject) => {
        queue.push({run, resolve, reject});
        pump();
    });
}


// -----------------------------------------------------------------------------
// Supported endpoints and query parameters
// -----------------------------------------------------------------------------

/*
 * Endpoint-specific parameter allowlists prevent callers from using
 * this service as an unrestricted proxy to the external TMDB API.
 *
 * Shared parameter groups reduce duplication between related
 * endpoints. Whitespace separates individual parameter names.
 */

// Parameters shared by paginated media lists.
const listKeys = "language page";

// Parameters shared by search endpoints.
const searchKeys = `${listKeys} query include_adult`;

// Discovery parameters shared by movies and television shows.
const discoverKeys = `
    ${listKeys}
    include_adult
    sort_by
    with_genres
    without_genres
    vote_average.gte
    vote_average.lte
    vote_count.gte
    vote_count.lte
    with_runtime.gte
    with_runtime.lte
    with_watch_providers
    without_watch_providers
    with_watch_monetization_types
    watch_region
    with_original_language
    with_origin_country
    with_keywords
    without_keywords
    with_companies
    without_companies
`;

// Additional discovery parameters specific to movies.
const movieDiscoverKeys = `
    ${discoverKeys}
    certification
    certification.gte
    certification.lte
    certification_country
    include_video
    primary_release_year
    primary_release_date.gte
    primary_release_date.lte
    release_date.gte
    release_date.lte
    region
    year
    with_cast
    with_crew
    with_people
    with_release_type
`;

// Additional discovery parameters specific to television shows.
const tvDiscoverKeys = `
    ${discoverKeys}
    air_date.gte
    air_date.lte
    first_air_date_year
    first_air_date.gte
    first_air_date.lte
    include_null_first_air_dates
    screened_theatrically
    timezone
    with_networks
    with_status
    with_type
`;

// Additional resources that may be included in a title details response.
const commonExtras = `
    credits
    videos
    images
    recommendations
    similar
    reviews
    external_ids
    watch/providers
    keywords
`;

/*
 * Each endpoint rule contains:
 *
 * 1. A regular expression matching the supported endpoint path.
 * 2. A whitespace-separated list of permitted query parameters.
 * 3. An optional list of permitted append_to_response resources.
 *
 * Add new supported endpoints here rather than bypassing validation
 * in buildUrl().
 */

const rules = [
    // Movie and television lists.
    [
        /^movie\/(top_rated|now_playing|popular|upcoming)$/,
        `${listKeys} region`
    ],
    [
        /^tv\/(top_rated|popular|airing_today|on_the_air)$/,
        listKeys
    ],

    // Trending media.
    [
        /^trending\/(all|movie|tv|person)\/(day|week)$/,
        listKeys
    ],

    // Search endpoints.
    [
        /^search\/movie$/,
        `${searchKeys} primary_release_year year region`
    ],
    [
        /^search\/tv$/,
        `${searchKeys} first_air_date_year year`
    ],
    [
        /^search\/(multi|person)$/,
        searchKeys
    ],
    [
        /^search\/(keyword|company)$/,
        "query page"
    ],

    // Filtered media discovery.
    [
        /^discover\/movie$/,
        movieDiscoverKeys
    ],
    [
        /^discover\/tv$/,
        tvDiscoverKeys
    ],

    // Individual title details.
    [
        /^movie\/[1-9]\d{0,9}$/,
        "language append_to_response include_image_language include_video_language",
        `${commonExtras} release_dates`
    ],
    [
        /^tv\/[1-9]\d{0,9}$/,
        "language append_to_response include_image_language include_video_language",
        `${commonExtras} content_ratings aggregate_credits`
    ],

    // Title-specific streaming availability.
    [
        /^(movie|tv)\/[1-9]\d{0,9}\/watch\/providers$/,
        ""
    ],

    // Credits and external identifiers.
    [
        /^(movie|tv)\/[1-9]\d{0,9}\/(credits|external_ids)$/,
        "language"
    ],

    // Images and videos.
    [
        /^(movie|tv)\/[1-9]\d{0,9}\/images$/,
        "language include_image_language"
    ],
    [
        /^(movie|tv)\/[1-9]\d{0,9}\/videos$/,
        "language include_video_language"
    ],

    // Related media and reviews.
    [
        /^(movie|tv)\/[1-9]\d{0,9}\/(recommendations|similar|reviews)$/,
        listKeys
    ],

    // Release dates, content ratings, and aggregate credits.
    [
        /^movie\/[1-9]\d{0,9}\/release_dates$/,
        ""
    ],
    [
        /^tv\/[1-9]\d{0,9}\/(content_ratings|aggregate_credits)$/,
        "language"
    ],

    // Genre and streaming provider reference data.
    [
        /^genre\/(movie|tv)\/list$/,
        "language"
    ],
    [
        /^watch\/providers\/(movie|tv)$/,
        "language watch_region"
    ],
    [
        /^watch\/providers\/regions$/,
        "language"
    ],

    // Age certification reference data.
    [
        /^certification\/(movie|tv)\/list$/,
        ""
    ],

    // General TMDB configuration and reference data.
    [
        /^configuration(\/(countries|jobs|languages|primary_translations|timezones))?$/,
        ""
    ]

    // Convert parameter lists into sets for efficient membership checks.
].map(([path, keys, extras = ""]) => ({
    path,
    keys: new Set(keys.split(/\s+/).filter(Boolean)),
    extras: new Set(extras.split(/\s+/).filter(Boolean))
}));


// -----------------------------------------------------------------------------
// Request validation
// -----------------------------------------------------------------------------

/**
 * Constructs a validated URL for a supported TMDB endpoint.
 *
 * Restricts requests to approved relative paths and endpoint-specific
 * query parameters. Rejects duplicate parameters, unsupported appended
 * resources, invalid page numbers, and nonscalar parameter values.
 *
 * Null, undefined, and empty-string parameter values are omitted after
 * their parameter names have been validated.
 *
 * @param {string} path 
 * @param {object|URLSearchParams} params - Requested query parameters.
 * @returns {URL} 
 * @throws {TmdbError} With status 400 if the endpoint or any query
 *     parameter fails validation.
 */
function buildUrl(path, params) {
    // Restrict paths to expected characters. This rejects absolute URLs,
    // path traversal sequences, and embedded query strings.
    if (typeof path !== "string" || /[^a-z0-9_/]/.test(path)) {
        throw new TmdbError(400, "Invalid TMDB endpoint");
    }

    // Find the allowlist rule associated with the requested endpoint.
    const rule = rules.find((rule) => rule.path.test(path));

    if (!rule) {
        throw new TmdbError(400, "Unsupported TMDB endpoint");
    }

    const url = new URL(path, BASE_URL);

    // Track previously encountered parameters to reject duplicates.
    const seen = new Set();

    // Accept either URLSearchParams or a plain parameter object.
    const entries =
        params instanceof URLSearchParams
            ? params
            : Object.entries(params);

    for (const [key, value] of entries) {
        // Reject unsupported parameter names and duplicate entries.
        if (!rule.keys.has(key) || seen.has(key)) {
            throw new TmdbError(
                400,
                `Unsupported or duplicate TMDB parameter: ${key}`
            );
        }

        seen.add(key);

        // Omit optional parameters that have not been assigned a value.
        if (value === undefined || value === null || value === "") {
            continue;
        }

        // Only accept scalar values and finite numbers.
        if (
            !["string", "number", "boolean"].includes(typeof value) ||
            (typeof value === "number" && !Number.isFinite(value))
        ) {
            throw new TmdbError(
                400,
                "TMDB parameters must be scalar values"
            );
        }

        const str = String(value);

        // Limit the size of individual query parameter values.
        if (str.length > 500) {
            throw new TmdbError(400, "TMDB parameter is too long");
        }

        // Restrict pagination to the supported integer range.
        if (
            key === "page" &&
            (
                !/^\d+$/.test(str) ||
                Number(str) < 1 ||
                Number(str) > 500
            )
        ) {
            throw new TmdbError(
                400,
                "Page must be an integer from 1 to 500"
            );
        }

        // Validate every requested appended resource against the
        // endpoint's resource allowlist.
        if (
            key === "append_to_response" &&
            !str.split(",").every((extra) => rule.extras.has(extra))
        ) {
            throw new TmdbError(
                400,
                "Unsupported append_to_response value"
            );
        }

        // URLSearchParams handles query parameter encoding.
        url.searchParams.set(key, str);
    }

    // Search endpoints require a query containing non-whitespace text.
    if (
        path.startsWith("search/") &&
        !url.searchParams.get("query")?.trim()
    ) {
        throw new TmdbError(
            400,
            "Search requires a non-empty query"
        );
    }

    return url;
}

/**
 * Converts an HTTP Retry-After header into a delay in seconds.
 *
 * Supports both integer-second values and HTTP date strings.
 * Missing, expired, or invalid values fall back to one second.
 *
 * @param {string|null} header - Retry-After response header.
 * @returns {number} Retry delay in seconds, with a minimum of one second.
 */
function retryDelay(header) {
    // Handle a delay expressed directly in seconds.
    if (header && /^\d+$/.test(header)) {
        return Math.max(1, Number(header));
    }

    // Otherwise, attempt to interpret the header as an HTTP date.
    const date = Date.parse(header ?? "");

    return Number.isFinite(date)
        ? Math.max(1, Math.ceil((date - Date.now()) / 1000))
        : 1;
}


// -----------------------------------------------------------------------------
// Public TMDB service interface
// -----------------------------------------------------------------------------

/**
 * Sends an authenticated GET request to a supported TMDB API endpoint.
 *
 * Validates the endpoint and query parameters before adding the request
 * to the shared rate-limited queue. Authentication uses the TMDB read
 * access token loaded by the backend configuration module.
 *
 * HTTP 429 responses pause subsequent queued requests for the duration
 * specified by the upstream Retry-After header. The failed request itself
 * is not automatically retried.
 *
 * Returns the original parsed TMDB JSON response without transforming
 * its structure or exposing the underlying HTTP Response object.
 *
 * @param {string} path 
 * @param {object|URLSearchParams} [params={}] 
 * @returns {Promise<*>}
 *
 * @throws {TmdbError} With status 400 for invalid endpoints or parameters.
 * @throws {TmdbError} With status 404 if TMDB reports a missing resource.
 * @throws {TmdbError} With status 422 if TMDB rejects the request content.
 * @throws {TmdbError} With status 429 if TMDB rate-limits the request.
 * @throws {TmdbError} With status 502 for other upstream request failures.
 * @throws {TmdbError} With status 503 if the pending request queue is full.
 * @throws {TmdbError} With status 504 if the request times out.
 *
 * @example
 * const movies = await tmdbRequest("movie/popular", {
 *     language: "en-US",
 *     page: 1
 * });
 *
 * @example
 * const details = await tmdbRequest("movie/550", {
 *     append_to_response: "credits,watch/providers"
 * });
 */
export async function tmdbRequest(path, params = {}) {
    // Validate requests before allowing them to occupy queue capacity.
    const url = buildUrl(path, params);

    // The read access token is loaded and validated during backend
    // initialization by config/env.js.
    const token = config.apiKeys.tmdb;

    return enqueue(async () => {
        try {
            const response = await fetch(url, {
                method: "GET",

                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: "application/json"
                },

                signal: AbortSignal.timeout(TIMEOUT_MS),

                // Reject redirects rather than forwarding authenticated
                // requests to an unexpected destination.
                redirect: "error"
            });

            // Respect rate limits imposed by the upstream TMDB service.
            if (response.status === 429) {
                const seconds = retryDelay(
                    response.headers.get("Retry-After")
                );

                // Extend the shared cooldown without shortening an
                // existing, longer cooldown.
                pausedUntil = Math.max(
                    pausedUntil,
                    performance.now() + seconds * 1000
                );

                // Reevaluate scheduling using the updated cooldown.
                pump();

                // Discard the unused response body.
                await response.body?.cancel();

                throw new TmdbError(
                    429,
                    "TMDB rate limit reached",
                    seconds
                );
            }

            // Translate unsuccessful upstream responses into errors
            // that can be handled consistently by backend routes.
            if (!response.ok) {
                await response.body?.cancel();

                // Preserve relevant client errors, but do not present
                // upstream authentication failures as authentication
                // failures belonging to the application's own user.
                const status =
                    [400, 404, 422].includes(response.status)
                        ? response.status
                        : 502;

                throw new TmdbError(
                    status,
                    `TMDB request failed: HTTP ${response.status}`
                );
            }

            // Preserve the original TMDB JSON response structure.
            return await response.json();

        } catch (error) {
            // Preserve errors already classified by this service.
            if (error instanceof TmdbError) {
                throw error;
            }

            // Translate aborted or timed-out requests into HTTP 504.
            if (
                error.name === "TimeoutError" ||
                error.name === "AbortError"
            ) {
                throw new TmdbError(504, "TMDB request timed out");
            }

            // Normalize other network and response parsing failures
            // without exposing internal request details.
            throw new TmdbError(502, "TMDB request failed");
        }
    });
}