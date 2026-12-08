/**
 * routes/userMedia.js
 *
 * GET  /user-media/recent  Get recently viewed titles
 * POST /user-media/recent  Record a viewed title
 */

import express from "express";
import {AccountError, withAccountTransaction} from "../services/accountTransaction.js";
import pool from "../config/database.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

const MEDIA_TYPES = ["movie", "tv"];
const RECENT_LIMIT = 50;

// All user media routes require authentication.
router.use(authMiddleware);

/**
 * Retrieve recently viewed titles, newest first.
 */
router.get("/recent", async (req, res) => {
    try {
        const [rows] = await pool.execute(
            `SELECT media_type AS mediaType,
                    media_id AS mediaId
             FROM user_media
             WHERE user_id = ?
               AND list_type = 'recent'
             ORDER BY updated_at DESC, media_type, media_id
             LIMIT ${RECENT_LIMIT}`,
            [req.user.id]
        );

        res.json(rows);
    } catch (error) {
        console.error("Error loading recently viewed:", error);
        res.status(500).json({
            error: "Failed to load recently viewed titles"
        });
    }
});

/**
 * Record a viewed title and remove excess history.
 */
router.post("/recent", async (req, res) => {
    const {mediaType, mediaId} = req.body ?? {};
    const id = Number(mediaId);

    if (
        !MEDIA_TYPES.includes(mediaType) ||
        !/^\d+$/.test(String(mediaId ?? "")) ||
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        id > 4294967295
    ) {
        return res.status(400).json({
            error: "Valid mediaType and mediaId are required"
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Serialize history updates for this user.
        const [users] = await connection.execute(
            `SELECT id, session_version FROM users
             WHERE id = ?
             FOR UPDATE`,
            [req.user.id]
        );

        if (users.length === 0 || Number(users[0].session_version) !== Number(req.user.session_version)) {
            await connection.rollback();
            return res.status(401).json({
                error: "User not found"
            });
        }

        // Insert a new title or update an existing title's timestamp.
        await connection.execute(
            `INSERT INTO user_media
                (user_id, media_type, media_id, list_type, updated_at)
             VALUES (?, ?, ?, 'recent', CURRENT_TIMESTAMP(6))
             ON DUPLICATE KEY UPDATE
                updated_at = CURRENT_TIMESTAMP(6)`,
            [req.user.id, mediaType, id]
        );

        // Determine how many titles are stored.
        const [rows] = await connection.execute(
            `SELECT COUNT(*) AS total
             FROM user_media
             WHERE user_id = ?
               AND list_type = 'recent'`,
            [req.user.id]
        );

        const excess = Number(rows[0].total) - RECENT_LIMIT;

        // Remove the oldest entries if the limit is exceeded.
        if (excess > 0) {
            await connection.execute(
                `DELETE FROM user_media
                 WHERE user_id = ?
                   AND list_type = 'recent'
                 ORDER BY updated_at ASC,
                          media_type DESC,
                          media_id DESC
                 LIMIT ${excess}`,
                [req.user.id]
            );
        }

        await connection.commit();

        res.json({message: "View recorded"});
    } catch (error) {
        if (connection) {
            await connection.rollback().catch(console.error);
        }

        console.error("Error recording view:", error);
        res.status(500).json({
            error: "Failed to record view"
        });
    } finally {
        connection?.release();
    }
});

const SAVED_LIST_TYPES = ["favorite", "watchlist"];

function validSavedMedia(mediaType, mediaId) {
    const id = Number(mediaId);

    return (
        MEDIA_TYPES.includes(mediaType) &&
        /^\d+$/.test(String(mediaId ?? "")) &&
        Number.isSafeInteger(id) &&
        id > 0 &&
        id <= 4294967295
    );
}

/**
 * Retrieve the user's favorites or watchlist.
 */
router.get("/lists/:listType", async (req, res) => {
    const {listType} = req.params;

    if (!SAVED_LIST_TYPES.includes(listType)) {
        return res.status(400).json({
            error: "Invalid list type"
        });
    }

    try {
        const [rows] = await pool.execute(
            `SELECT media_type AS mediaType,
                    media_id AS mediaId
             FROM user_media
             WHERE user_id = ?
               AND list_type = ?
             ORDER BY updated_at DESC, media_type, media_id`,
            [req.user.id, listType]
        );

        res.json(rows);
    } catch (error) {
        console.error("Error loading list:", error);
        res.status(500).json({
            error: "Failed to load list"
        });
    }
});

/**
 * Determine which lists contain a particular title.
 */
router.get("/membership/:mediaType/:mediaId", async (req, res) => {
    const {mediaType, mediaId} = req.params;

    if (!validSavedMedia(mediaType, mediaId)) {
        return res.status(400).json({
            error: "Invalid media type or ID"
        });
    }

    try {
        const [rows] = await pool.execute(
            `SELECT list_type
             FROM user_media
             WHERE user_id = ?
               AND media_type = ?
               AND media_id = ?
               AND list_type IN ('favorite', 'watchlist')`,
            [req.user.id, mediaType, Number(mediaId)]
        );

        res.json({
            favorite: rows.some(row => row.list_type === "favorite"),
            watchlist: rows.some(row => row.list_type === "watchlist")
        });
    } catch (error) {
        console.error("Error checking list membership:", error);
        res.status(500).json({
            error: "Failed to check list membership"
        });
    }
});

/**
 * Add a title to a list.
 */
router.put("/lists/:listType/:mediaType/:mediaId", async (req, res) => {
    const {listType, mediaType, mediaId} = req.params;

    if (
        !SAVED_LIST_TYPES.includes(listType) ||
        !validSavedMedia(mediaType, mediaId)
    ) {
        return res.status(400).json({
            error: "Invalid list type, media type, or ID"
        });
    }

    try {
        await withAccountTransaction(req.user, (db) => db.execute(
            `INSERT INTO user_media
                (user_id, media_type, media_id, list_type)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE updated_at = updated_at`,
            [req.user.id, mediaType, Number(mediaId), listType]
        ));

        res.json({saved: true});
    } catch (error) {
        if (error instanceof AccountError) return res.status(error.status).json({error: error.message});
        console.error("Error adding title to list:", error);
        res.status(500).json({
            error: "Failed to add title"
        });
    }
});

/**
 * Remove a title from a list.
 */
router.delete("/lists/:listType/:mediaType/:mediaId", async (req, res) => {
    const {listType, mediaType, mediaId} = req.params;

    if (
        !SAVED_LIST_TYPES.includes(listType) ||
        !validSavedMedia(mediaType, mediaId)
    ) {
        return res.status(400).json({
            error: "Invalid list type, media type, or ID"
        });
    }

    try {
        await pool.execute(
            `DELETE FROM user_media
             WHERE user_id = ?
               AND media_type = ?
               AND media_id = ?
               AND list_type = ?`,
            [req.user.id, mediaType, Number(mediaId), listType]
        );

        res.json({saved: false});
    } catch (error) {
        console.error("Error removing title from list:", error);
        res.status(500).json({
            error: "Failed to remove title"
        });
    }
});

export default router;