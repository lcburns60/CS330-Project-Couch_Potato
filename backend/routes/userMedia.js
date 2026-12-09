/**
 * userMedia.js
 *
 * Defines the API endpoints for managing a user's media lists,
 * including recently viewed titles, favorites, and watchlist.
 *
 * Responsibilities:
 * - Record and retrieve recently viewed titles.
 * - Limit the number of titles stored in viewing history.
 * - Retrieve titles saved in the user's favorites and watchlist.
 * - Determine whether a title belongs to either saved list.
 * - Add and remove titles from saved lists.
 *
 * All three list types are stored in the user_media database table
 * and are distinguished by the list_type column.
 *
 * Endpoints (relative to the router mount path):
 *
 * GET    /recent                             - Retrieve viewing history.
 * POST   /recent                             - Record a viewed title.
 * GET    /lists/:listType                    - Retrieve a saved list.
 * GET    /membership/:mediaType/:mediaId     - Check list membership.
 * PUT    /lists/:listType/:mediaType/:mediaId - Add a title to a list.
 * DELETE /lists/:listType/:mediaType/:mediaId - Remove a title from a list.
 *
 * All endpoints require authentication and operate exclusively
 * on media associated with the authenticated user's account.
 */

import express from "express";

import pool from "../config/database.js";
import authMiddleware from "../middleware/authMiddleware.js";

import {
    AccountError,
    withAccountTransaction
} from "../services/accountTransaction.js";

const router = express.Router();

// Supported TMDB media categories.
const MEDIA_TYPES = ["movie", "tv"];

// Maximum number of recently viewed titles stored per user.
const RECENT_LIMIT = 50;

// List types that users can manually add titles to or remove them from.
const SAVED_LIST_TYPES = ["favorite", "watchlist"];


// Require authentication before accessing any user media endpoint.
router.use(authMiddleware);


/**
 * Validates the media type and identifier of a title.
 *
 * The media type must be one of the supported TMDB categories.
 * The media ID must be a positive integer within the range of
 * an unsigned 32-bit integer.
 *
 * @param {string} mediaType - Media category ("movie" or "tv").
 * @param {string|number} mediaId - TMDB identifier of the title.
 * @returns {boolean} Whether the media type and ID are valid.
 */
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


// ============================================================
// Recently Viewed Endpoints
// ============================================================

/**
 * GET /recent
 *
 * Retrieves the authenticated user's recently viewed titles,
 * ordered from most recently viewed to least recently viewed.
 *
 * The number of returned titles is limited by RECENT_LIMIT.
 * Only media identifiers and media types are returned; additional
 * title information must be retrieved separately.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - Array of objects containing mediaType and mediaId.
 * - An empty array if the user has no viewing history.
 *
 * Errors:
 * - 500: Unable to retrieve viewing history.
 */
router.get("/recent", async (req, res) => {
    try {
        // Use media type and ID as secondary ordering criteria
        // to ensure consistent results when timestamps are equal.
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
 * POST /recent
 *
 * Records a title in the authenticated user's viewing history.
 *
 * If the title already exists in the viewing history, its timestamp
 * is updated rather than creating a duplicate entry.
 *
 * If the history exceeds RECENT_LIMIT, the oldest entries are
 * removed until the limit is satisfied.
 *
 * All database mutations occur within a single transaction to
 * prevent concurrent requests from exceeding the history limit
 * or leaving the history partially updated.
 *
 * Request body:
 * - mediaType: Media category ("movie" or "tv").
 * - mediaId: TMDB identifier of the viewed title.
 *
 * Response (200):
 * - message: "View recorded".
 *
 * Errors:
 * - 400: Invalid media type or identifier.
 * - 401: Account no longer exists or session version is invalid.
 * - 500: Unable to record the viewed title.
 */
router.post("/recent", async (req, res) => {
    const { mediaType, mediaId } = req.body ?? {};
    const id = Number(mediaId);

    // Validate the media category and ensure the ID is a positive
    // integer within the unsigned 32-bit integer range.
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
        // Acquire a dedicated database connection so that all
        // operations are performed within the same transaction.
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock the user's database record until the transaction ends.
        // This serializes concurrent history updates for the same user.
        const [users] = await connection.execute(
            `SELECT id, session_version FROM users
             WHERE id = ?
             FOR UPDATE`,
            [req.user.id]
        );

        // Revalidate the account and session after acquiring the lock.
        // This prevents an outdated session from recording history
        // following an account deletion or session invalidation.
        if (
            users.length === 0 ||
            Number(users[0].session_version) !==
                Number(req.user.session_version)
        ) {
            await connection.rollback();

            return res.status(401).json({
                error: "User not found"
            });
        }

        // Insert a newly viewed title or refresh the timestamp of
        // an existing title, moving it to the front of the history.
        //
        // Microsecond timestamp precision helps distinguish titles
        // viewed within the same second.
        await connection.execute(
            `INSERT INTO user_media
                (user_id, media_type, media_id, list_type, updated_at)
             VALUES (?, ?, ?, 'recent', CURRENT_TIMESTAMP(6))
             ON DUPLICATE KEY UPDATE
                updated_at = CURRENT_TIMESTAMP(6)`,
            [req.user.id, mediaType, id]
        );

        // Count the user's recently viewed titles after insertion.
        // Favorites and watchlist entries are excluded from this count.
        const [rows] = await connection.execute(
            `SELECT COUNT(*) AS total
             FROM user_media
             WHERE user_id = ?
               AND list_type = 'recent'`,
            [req.user.id]
        );

        // Calculate how many entries exceed the configured limit.
        const excess = Number(rows[0].total) - RECENT_LIMIT;

        // Remove the oldest entries when the history limit is exceeded.
        // Secondary ordering criteria ensure consistent removal when
        // multiple entries have identical timestamps.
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

        // Commit both the history update and any required removals.
        await connection.commit();

        res.json({
            message: "View recorded"
        });

    } catch (error) {
        // Undo uncommitted database changes if an operation fails.
        if (connection) {
            await connection.rollback().catch(console.error);
        }

        console.error("Error recording view:", error);

        res.status(500).json({
            error: "Failed to record view"
        });

    } finally {
        // Return the connection to the pool regardless of whether
        // the transaction succeeded or failed.
        connection?.release();
    }
});


// ============================================================
// Saved Media List Endpoints
// ============================================================

/**
 * GET /lists/:listType
 *
 * Retrieves all titles belonging to the authenticated user's
 * specified saved list, ordered by most recently added first.
 *
 * Unlike recently viewed history, this endpoint does not impose
 * a maximum number of returned titles.
 *
 * Path parameters:
 * - listType: Saved list category ("favorite" or "watchlist").
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - Array of objects containing mediaType and mediaId.
 * - An empty array if the selected list contains no titles.
 *
 * Errors:
 * - 400: Invalid list type.
 * - 500: Unable to retrieve the selected list.
 */
router.get("/lists/:listType", async (req, res) => {
    const { listType } = req.params;

    // Prevent access to unsupported list categories.
    if (!SAVED_LIST_TYPES.includes(listType)) {
        return res.status(400).json({
            error: "Invalid list type"
        });
    }

    try {
        // Retrieve only titles associated with the authenticated
        // user and the requested list category.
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
 * GET /membership/:mediaType/:mediaId
 *
 * Determines whether a particular title belongs to the user's
 * favorites, watchlist, both lists, or neither list.
 *
 * Allows the frontend to determine the saved state of a title
 * without retrieving the user's entire media library.
 *
 * Path parameters:
 * - mediaType: Media category ("movie" or "tv").
 * - mediaId: TMDB identifier of the title.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - favorite: Boolean indicating membership in favorites.
 * - watchlist: Boolean indicating membership in the watchlist.
 *
 * Errors:
 * - 400: Invalid media type or identifier.
 * - 500: Unable to determine list membership.
 */
router.get("/membership/:mediaType/:mediaId", async (req, res) => {
    const { mediaType, mediaId } = req.params;

    if (!validSavedMedia(mediaType, mediaId)) {
        return res.status(400).json({
            error: "Invalid media type or ID"
        });
    }

    try {
        // Retrieve the saved list categories containing this title.
        // Recently viewed history is excluded from membership checks.
        const [rows] = await pool.execute(
            `SELECT list_type
             FROM user_media
             WHERE user_id = ?
               AND media_type = ?
               AND media_id = ?
               AND list_type IN ('favorite', 'watchlist')`,
            [req.user.id, mediaType, Number(mediaId)]
        );

        // Determine membership independently because a title
        // can belong to both saved lists simultaneously.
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
 * PUT /lists/:listType/:mediaType/:mediaId
 *
 * Adds a title to the authenticated user's specified saved list.
 *
 * This operation is idempotent: submitting the same request
 * multiple times does not create duplicate entries or change
 * the timestamp of an existing entry.
 *
 * Path parameters:
 * - listType: Saved list category ("favorite" or "watchlist").
 * - mediaType: Media category ("movie" or "tv").
 * - mediaId: TMDB identifier of the title.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - saved: true.
 *
 * Errors:
 * - 400: Invalid list type, media type, or identifier.
 * - AccountError: Account-related transaction failure.
 * - 500: Unable to add the title to the selected list.
 */
router.put("/lists/:listType/:mediaType/:mediaId", async (req, res) => {
    const { listType, mediaType, mediaId } = req.params;

    if (
        !SAVED_LIST_TYPES.includes(listType) ||
        !validSavedMedia(mediaType, mediaId)
    ) {
        return res.status(400).json({
            error: "Invalid list type, media type, or ID"
        });
    }

    try {
        // Use the account transaction service to coordinate
        // the insertion with other account-level mutations.
        // If the title is already saved, leave the existing
        // record and timestamp unchanged.
        await withAccountTransaction(req.user, (db) => db.execute(
            `INSERT INTO user_media
                (user_id, media_type, media_id, list_type)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE updated_at = updated_at`,
            [req.user.id, mediaType, Number(mediaId), listType]
        ));

        res.json({
            saved: true
        });

    } catch (error) {
        // Preserve the status and message of known account errors.
        if (error instanceof AccountError) {
            return res.status(error.status).json({
                error: error.message
            });
        }

        console.error("Error adding title to list:", error);

        res.status(500).json({
            error: "Failed to add title"
        });
    }
});


/**
 * DELETE /lists/:listType/:mediaType/:mediaId
 *
 * Removes a title from the authenticated user's specified saved list.
 *
 * Removing a title from one list does not affect its membership
 * in other lists or its presence in recently viewed history.
 *
 * This operation is idempotent: removing a title that is not
 * present in the selected list is also considered successful.
 *
 * Path parameters:
 * - listType: Saved list category ("favorite" or "watchlist").
 * - mediaType: Media category ("movie" or "tv").
 * - mediaId: TMDB identifier of the title.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - saved: false.
 *
 * Errors:
 * - 400: Invalid list type, media type, or identifier.
 * - 500: Unable to remove the title from the selected list.
 */
router.delete("/lists/:listType/:mediaType/:mediaId", async (req, res) => {
    const { listType, mediaType, mediaId } = req.params;

    if (
        !SAVED_LIST_TYPES.includes(listType) ||
        !validSavedMedia(mediaType, mediaId)
    ) {
        return res.status(400).json({
            error: "Invalid list type, media type, or ID"
        });
    }

    try {
        // Restrict deletion to the authenticated user, selected
        // title, media category, and specified list.
        await pool.execute(
            `DELETE FROM user_media
             WHERE user_id = ?
               AND media_type = ?
               AND media_id = ?
               AND list_type = ?`,
            [req.user.id, mediaType, Number(mediaId), listType]
        );

        res.json({
            saved: false
        });

    } catch (error) {
        console.error("Error removing title from list:", error);

        res.status(500).json({
            error: "Failed to remove title"
        });
    }
});

export default router;