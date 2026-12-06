import {Router} from "express";

import {getTitlePrices} from "../services/titlePrices.js";

export const titlePricesRouter = Router();

titlePricesRouter.get("/:mediaType/:tmdbId", async (req, res) => {
    try {
        const result = await getTitlePrices(req.params.tmdbId, req.params.mediaType);
        res.json(result);
    } catch (error) {
        if (error instanceof TypeError) {
            return res.status(400).json({error: error.message});
        }
        console.error("Title pricing failed:", error);
        return res.status(500).json({error: "Unable to load title prices"});
    }
});
