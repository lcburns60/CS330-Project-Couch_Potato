/**
 * routes/reviews.js
 *
 * Review routes, mounted at /reviews in app.js:
 *   GET  /reviews?mediaType=movie&mediaId=550  list reviews for one title (public)
 *   POST /reviews                              post a review (requires login)
 *
 * mediaId is the TMDB id, mediaType is "movie" or "tv".
 */
import express from "express";

import {AccountError, withAccountTransaction} from "../services/accountTransaction.js";
import pool from "../config/database.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

const MEDIA_TYPES = ["movie", "tv"];

/**
 * Lists reviews for one title, newest first, shaped for the ReviewCard component.
 * @route GET /reviews
 * @query {string} mediaType - "movie" or "tv"
 * @query {number} mediaId - TMDB id
 * @returns 200 [{ id, name, title, rating, date, text }], 400 on bad input
 */
router.get("/", async (req, res) => {
    const {mediaType, mediaId} = req.query ?? {};
    if (!MEDIA_TYPES.includes(mediaType) || !/^\d+$/.test(mediaId ?? "")) {
        return res
            .status(400)
            .json({error: "mediaType (movie or tv) and a numeric mediaId are required"});
    }

    try {
        const [rows] = await pool.execute(
            `SELECT r.id, u.username AS name, r.title, r.rating, r.body AS text, r.created_at
             FROM reviews r
             JOIN users u ON u.id = r.user_id
             WHERE r.media_type = ? AND r.media_id = ?
             ORDER BY r.created_at DESC`,
            [mediaType, Number(mediaId)]
        );

        res.json(
            rows.map((row) => ({
                id: row.id,
                name: row.name,
                title: row.title,
                rating: row.rating,
                text: row.text,
                date: new Date(row.created_at).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric"
                })
            }))
        );
    } catch (error) {
        console.error("Error loading reviews:", error);
        res.status(500).json({error: "Failed to load reviews"});
    }
});

/**
 * Posts a review as the logged-in user.
 * @route POST /reviews
 * @body {string} mediaType - "movie" or "tv"
 * @body {number} mediaId - TMDB id
 * @body {string} title
 * @body {number} rating - 1 to 5
 * @body {string} text
 * @returns 201 on success, 400 on bad input, 401 if not logged in
 */
router.post("/", authMiddleware, async (req, res) => {
    const {mediaType, mediaId, mediaTitle, title, rating, text} = req.body ?? {};
    const ratingNum = Number(rating);

    if (!MEDIA_TYPES.includes(mediaType) || !/^\d+$/.test(String(mediaId ?? ""))) {
        return res
            .status(400)
            .json({error: "mediaType (movie or tv) and a numeric mediaId are required"});
    }
    if (typeof title !== "string" || !title.trim() || title.trim().length > 150) {
        return res.status(400).json({error: "title is required (150 characters max)"});
    }
    if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({error: "text is required"});
    }
    if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        return res.status(400).json({error: "rating must be a whole number from 1 to 5"});
    }

    try {
        const [result] = await withAccountTransaction(req.user, (db) => db.execute(
            `INSERT INTO reviews (user_id, media_type, media_id, media_title, title, rating, body)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user.id,
                mediaType,
                Number(mediaId),
                typeof mediaTitle === "string" ? mediaTitle.trim().slice(0, 255) : null,
                title.trim(),
                ratingNum,
                text.trim()
            ]
        ));
        res.status(201).json({id: result.insertId, message: "Review posted"});
    } catch (error) {
        if (error instanceof AccountError) return res.status(error.status).json({error: error.message});
        console.error("Error posting review:", error);
        res.status(500).json({error: "Failed to post review"});
    }
});

// All reviews written by the logged-in user, newest first
// All reviews written by the logged-in user, newest first
router.get("/mine", authMiddleware, async (req, res) => {
    try {
        const [rows] = await pool.execute(
            `SELECT id, media_type, media_id, media_title, title, rating, body
             FROM reviews
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [req.user.id]
        );
        res.json(
            rows.map((row) => ({
                id: row.id,
                show: row.media_title || `${row.media_type} ${row.media_id}`,
                mediaType: row.media_type,
                mediaId: row.media_id,
                title: row.title,
                rating: row.rating,
                text: row.body
            }))
        );
    } catch (error) {
        console.error("Error loading user reviews:", error);
        res.status(500).json({error: "Failed to load your reviews"});
    }
});

// Delete one of your own reviews
router.delete("/:id", authMiddleware, async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) {
        return res.status(400).json({error: "Invalid review id"});
    }
    try {
        const [result] = await pool.execute("DELETE FROM reviews WHERE id = ? AND user_id = ?", [
            Number(req.params.id),
            req.user.id
        ]);
        if (result.affectedRows === 0) {
            return res.status(404).json({error: "Review not found"});
        }
        res.json({message: "Review deleted"});
    } catch (error) {
        console.error("Error deleting review:", error);
        res.status(500).json({error: "Failed to delete review"});
    }
});

export default router;
