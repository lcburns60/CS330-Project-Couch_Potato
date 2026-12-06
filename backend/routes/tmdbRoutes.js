import { Router } from "express";
import { tmdbRequest, TmdbError } from "../services/tmdbApi.js";

const router = Router();

// RegExp works in Express 4 and 5 without wildcard syntax differences.
router.get(/^\/.*$/, async (req, res) => {
    try {
        const path = req.path.slice(1);
        // Preserve dotted filter keys and reject duplicate parameters in the service.
        const queryIndex = req.url.indexOf("?");
        const params = new URLSearchParams(queryIndex === -1 ? "" : req.url.slice(queryIndex + 1));
        const data = await tmdbRequest(path, params);
        res.json(data);
    } catch (error) {
        const status = error instanceof TmdbError ? error.status : 500;
        if (error.retryAfter) res.set("Retry-After", String(error.retryAfter));
        if (status >= 500) console.error("TMDB service:", error.message);
        res.status(status).json({
            error: status === 500 ? "TMDB service is unavailable" :
                error instanceof TmdbError ? error.message : "TMDB service is unavailable",
        });
    }
});

export default router;
