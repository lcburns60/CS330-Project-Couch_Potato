/**
 * tmdbRoutes.js
 *
 * Provides a generic HTTP interface through which the frontend
 * can access the TMDB service without requiring a separate route
 * for each supported TMDB resource.
 *
 * This allows services/tmdbApi.js to serve both frontend requests
 * received through this router and direct requests from other
 * backend services, centralizing external API communication,
 * credential management, validation, and rate limiting.
 *
 * Responsibilities:
 * - Receive TMDB requests from the frontend.
 * - Extract requested resource paths and query parameters.
 * - Delegate external API requests to the TMDB service.
 * - Return retrieved media information to the frontend.
 * - Forward appropriate HTTP status codes and rate limit headers.
 * - Handle and log service failures.
 *
 * Endpoints (relative to the router mount path):
 *
 * GET /* - Request a resource through the TMDB service.
 *
 * Resource validation, API credentials, and external request
 * management are handled by services/tmdbApi.js.
 */

import { Router } from "express";

import { tmdbRequest, TmdbError } from "../services/tmdbApi.js";

const router = Router();


// ============================================================
// TMDB Proxy Endpoints
// ============================================================

/**
 * GET /*
 *
 * Provides a generic endpoint for retrieving TMDB resources
 * through the backend rather than contacting TMDB directly
 * from the frontend.
 *
 * Example resource paths:
 * - /movie/popular
 * - /movie/123
 * - /tv/123
 * - /search/movie
 * - /discover/movie
 * - /genre/movie/list
 *
 * Path parameters:
 * - Resource path identifying the requested TMDB endpoint.
 *
 * Query parameters:
 * - TMDB query parameters associated with the requested resource.
 * - Parameter validation is handled by the TMDB service.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - JSON data returned by the TMDB service.
 *
 * Errors:
 * - TmdbError: HTTP status and error information supplied by
 *   the TMDB service, with a generic message for status 500.
 * - 500: Unexpected error while processing the request.
 *
 * Response headers:
 * - Retry-After: Included when the error specifies a retry delay.
 */

// Match all resource paths relative to the TMDB router.
// Specific resource paths are validated by the TMDB service.
router.get("/{*path}", async (req, res) => {
    try {
        // Remove the leading slash from the requested resource path.
        const path = req.path.slice(1);

        // Locate the beginning of the original query string.
        const queryIndex = req.url.indexOf("?");

        // Parse the original query string instead of using req.query.
        // This preserves dotted filter keys and duplicate parameters,
        // allowing the TMDB service to detect and reject duplicates.
        const params = new URLSearchParams(
            queryIndex === -1
                ? ""
                : req.url.slice(queryIndex + 1)
        );

        // Delegate resource validation and retrieval to the service.
        const data = await tmdbRequest(path, params);

        // Return the retrieved data to the requesting client.
        res.json(data);

    } catch (error) {
        // Preserve known TMDB error status codes.
        // Treat unexpected errors as internal server errors.
        const status = error instanceof TmdbError
            ? error.status
            : 500;

        // Forward retry information when supplied by the error,
        // allowing clients to determine when to retry a request.
        if (error.retryAfter) {
            res.set("Retry-After", String(error.retryAfter));
        }

        // Log server-side failures for debugging.
        if (status >= 500) {
            console.error("TMDB service:", error.message);
        }

        // Return a generic message for internal server errors
        // while preserving other known TMDB error messages.
        res.status(status).json({
            error: status === 500
                ? "TMDB service is unavailable"
                : error instanceof TmdbError
                    ? error.message
                    : "TMDB service is unavailable",
        });
    }
});

export default router;