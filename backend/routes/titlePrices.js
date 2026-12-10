/**
 * titlePrices.js
 *
 * Defines the API endpoint for retrieving pricing and availability
 * information for movies and television shows.
 *
 * Responsibilities:
 * - Accept media identifiers and media types from client requests.
 * - Delegate pricing retrieval to the title pricing service.
 * - Return pricing information to the frontend.
 * - Handle invalid requests and unexpected service failures.
 *
 * Endpoints (relative to the router mount path):
 *
 * GET /:mediaType/:tmdbId - Retrieve pricing information for a title.
 */

import { Router } from "express";

import { getTitlePrices } from "../services/titlePrices.js";

export const titlePricesRouter = Router();


// ============================================================
// Title Pricing Endpoints
// ============================================================

/**
 * GET /:mediaType/:tmdbId
 *
 * Retrieves pricing and availability information for a specific
 * movie or television show using its TMDB identifier.
 *
 * Pricing retrieval and input validation are delegated to the
 * title pricing service, keeping this router responsible for
 * HTTP request and response handling.
 *
 * Path parameters:
 * - mediaType: Media category ("movie" or "show").
 * - tmdbId: Unique identifier assigned to the title by TMDB.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - Pricing and availability information returned by the
 *   title pricing service.
 *
 * Errors:
 * - 400: Invalid input resulting in a TypeError.
 * - 500: Unexpected failure while retrieving title prices.
 */
titlePricesRouter.get("/:mediaType/:tmdbId", async (req, res) => {
    try {
        // Delegate pricing retrieval to the service layer.
        const result = await getTitlePrices(
            req.params.tmdbId,
            req.params.mediaType
        );

        res.json(result);

    } catch (error) {
        // Treat TypeErrors as invalid client requests and return
        // the associated error message.
        if (error instanceof TypeError) {
            return res.status(400).json({
                error: error.message
            });
        }

        // Log unexpected failures on the backend for debugging
        // without exposing internal error details to the client.
        console.error("Title pricing failed:", error);

        return res.status(500).json({
            error: "Unable to load title prices"
        });
    }
});
