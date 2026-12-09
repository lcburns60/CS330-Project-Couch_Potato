/**
 * account.js
 *
 * Defines the authenticated account management API.
 *
 * Responsibilities:
 * - Retrieve and update user profiles.
 * - Upload and remove profile images.
 * - Change usernames and passwords.
 * - Delete personal data or entire user accounts.
 * 
 * Endpoints (relative to the router mount path):
 *
 * GET    /profile  - Retrieve profile information.
 * PATCH  /profile  - Update biography.
 * PATCH  /username - Change username.
 * PATCH  /password - Change password.
 * PUT    /avatar   - Upload or replace profile image.
 * DELETE /avatar   - Remove profile image.
 * DELETE /data     - Delete personal data.
 * DELETE /         - Delete user account.
 *
 * All endpoints require authentication.
 *
 * All endpoints require authentication. State-changing requests
 * containing an Origin header must originate from a trusted origin.
 *
 * Database user table is updated for account mutations to maintain
 * data consistency and prevent conflicting account operations.
 */

import express from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";

import pool from "../config/database.js";
import config from "../config/env.js";
import { authCookieOptions } from "../config/cookies.js";

import authMiddleware from "../middleware/authMiddleware.js";

import {
    AccountError,
    withAccountTransaction
} from "../services/accountTransaction.js";

import { publicUser, setSession } from "../services/session.js";
import { validateAvatar } from "../services/avatar.js";


const router = express.Router();


// ============================================================
// Rate Limiting
// ============================================================

/**
 * Limits password-sensitive operations to reduce the risk of
 * brute-force password attempts and repeated destructive requests.
 *
 * This limiter is shared by the password change, personal data
 * deletion, and account deletion endpoints.
 */
const passwordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: "Too many attempts. Please wait 15 minutes and try again."
    }
});


// ============================================================
// Router Middleware
// ============================================================

/**
 * Prevents account responses from being cached and rejects
 * state-changing requests from untrusted browser origins.
 *
 * CORS alone does not prevent browsers from submitting cross-site
 * state-changing requests. Checking the Origin header provides
 * an additional layer of protection.
 *
 * Requests without an Origin header are permitted because
 * non-browser clients may omit it.
 */
router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");

    const origin = req.get("Origin");

    // Only validate origins for state-changing requests.
    if (
        !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        origin &&
        origin !== new URL(config.frontendUrl).origin &&
        origin !== new URL(config.backendUrl).origin
    ) {
        return res.status(403).json({
            error: "Untrusted request origin"
        });
    }

    next();
});

// Require authentication before allowing access to any account endpoint.
router.use(authMiddleware);


// ============================================================
// Helper Functions
// ============================================================

/**
 * Wraps an asynchronous route handler with standardized error handling.
 *
 * Converts expected account and database errors into appropriate
 * HTTP responses. Unexpected errors are forwarded to the
 * application's centralized error-handling middleware.
 *
 * @param {Function} work - Asynchronous route handler to execute.
 * @returns {Function} Express-compatible route handler.
 */
function handle(work) {
    return async (req, res, next) => {
        try {
            await work(req, res);
        } catch (error) {
            // Handle expected account-related errors.
            if (error instanceof AccountError) {
                return res.status(error.status).json({
                    error: error.message
                });
            }

            // Handle violations of the database's UNIQUE constraints.
            if (error.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    error: "That username is already taken"
                });
            }

            // Handle input exceeding a database column's capacity.
            if (error.code === "ER_DATA_TOO_LONG") {
                return res.status(400).json({
                    error: "Input is too long"
                });
            }

            // Delegate unexpected errors to the global error handler.
            next(error);
        }
    };
}


/**
 * Retrieves the profile information associated with a user.
 *
 * Accepts either the database connection pool or an active
 * transaction connection, allowing the profile to be retrieved
 * both independently and during an account update.
 *
 * Stored profile images are converted from binary data into
 * Base64-encoded JPEG data URLs for use by the frontend.
 *
 * @param {Object} db - Database pool or transaction connection.
 * @param {number} id - Unique user ID.
 * @returns {Promise<Object>} User bio and avatar data URL.
 * @throws {AccountError} If the user account does not exist.
 */
async function profile(db, id) {
    const [rows] = await db.execute(
        "SELECT bio, profile_image FROM users WHERE id = ?",
        [id]
    );

    const row = rows[0];

    if (!row) {
        throw new AccountError(401, "Account not found");
    }

    // Return an empty bio or null avatar when no value is stored.
    return {
        bio: row.bio ?? "",
        avatarDataUrl: row.profile_image
            ? `data:image/jpeg;base64,${row.profile_image.toString("base64")}`
            : null
    };
}


/**
 * Verifies a supplied password against the user's stored password hash.
 *
 * Used to require additional confirmation before sensitive account
 * operations, even when the requesting user is already authenticated.
 *
 * @param {string} password - Plaintext password supplied by the user.
 * @param {Object} user - Database user record containing password_hash.
 * @returns {Promise<void>} Resolves when the password is correct.
 * @throws {AccountError} If the password is missing or incorrect.
 */
async function verifyPassword(password, user) {
    if (
        typeof password !== "string" ||
        !password ||
        !(await bcrypt.compare(password, user.password_hash))
    ) {
        throw new AccountError(401, "Current password is incorrect");
    }
}


// ============================================================
// Profile Management Endpoints
// ============================================================

/**
 * GET /profile
 *
 * Retrieves the authenticated user's biography and profile image.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - bio: User's biography.
 * - avatarDataUrl: Base64-encoded JPEG data URL, or null.
 */
router.get("/profile", handle(async (req, res) => {
    res.json(await profile(pool, req.user.id));
}));


/**
 * PATCH /profile
 *
 * Updates the authenticated user's biography.
 * An empty string may be supplied to remove the existing biography.
 *
 * Request body:
 * - bio: String containing at most 500 UTF-16 code units.
 *
 * Response (200):
 * - Updated profile information.
 *
 * Errors:
 * - 400: Bio is not a string or exceeds the permitted length.
 */
router.patch("/profile", handle(async (req, res) => {
    const { bio } = req.body ?? {};

    if (typeof bio !== "string" || bio.length > 500) {
        throw new AccountError(
            400,
            "Bio must be at most 500 characters"
        );
    }

    // Update and retrieve the profile within the same transaction.
    const result = await withAccountTransaction(
        req.user,
        async (db) => {
            await db.execute(
                "UPDATE users SET bio = ? WHERE id = ?",
                [bio, req.user.id]
            );

            return profile(db, req.user.id);
        }
    );

    res.json(result);
}));


// ============================================================
// Profile Image Management Endpoints
// ============================================================

/**
 * PUT /avatar
 *
 * Uploads or replaces the authenticated user's profile image.
 *
 * Image validation and preparation are delegated to the avatar
 * service before the image is written to the database.
 *
 * Request body:
 * - imageDataUrl: Data URL containing the uploaded image.
 *
 * Response (200):
 * - Updated profile information.
 */
router.put("/avatar", handle(async (req, res) => {
    const image = await validateAvatar(req.body?.imageDataUrl);

    const result = await withAccountTransaction(
        req.user,
        async (db) => {
            await db.execute(
                "UPDATE users SET profile_image = ? WHERE id = ?",
                [image, req.user.id]
            );

            return profile(db, req.user.id);
        }
    );

    res.json(result);
}));


/**
 * DELETE /avatar
 *
 * Removes the authenticated user's profile image by setting
 * the corresponding database field to NULL.
 *
 * Request body:
 * - None.
 *
 * Response (200):
 * - Confirmation that the profile image was removed.
 */
router.delete("/avatar", handle(async (req, res) => {
    await withAccountTransaction(req.user, (db) =>
        db.execute(
            "UPDATE users SET profile_image = NULL WHERE id = ?",
            [req.user.id]
        )
    );

    res.json({
        message: "Profile image removed"
    });
}));


// ============================================================
// Credential Management Endpoints
// ============================================================

/**
 * PATCH /username
 *
 * Changes the authenticated user's username.
 * Leading and trailing whitespace is removed before validation.
 *
 * The database's UNIQUE constraint is responsible for preventing
 * duplicate usernames, including those submitted concurrently.
 *
 * Request body:
 * - username: Desired username as a non-empty string.
 *
 * Response (200):
 * - user: Updated public user information.
 *
 * Errors:
 * - 400: Username is missing, empty, or too long.
 * - 409: Username is already taken.
 */
router.patch("/username", handle(async (req, res) => {
    const raw = req.body?.username;
    const username = typeof raw === "string" ? raw.trim() : "";

    if (!username) {
        throw new AccountError(400, "Username is required");
    }

    const user = await withAccountTransaction(
        req.user,
        async (db, current) => {
            // The database's UNIQUE index is the authoritative
            // duplicate check and respects the database's collation.
            await db.execute(
                "UPDATE users SET username = ? WHERE id = ?",
                [username, current.id]
            );

            // Return public user information rather than exposing
            // the complete database record.
            return publicUser({
                ...current,
                username
            });
        }
    );

    res.json({ user });
}));


/**
 * PATCH /password
 *
 * Changes the authenticated user's password after verifying
 * their current password.
 *
 * The new password must differ from the existing password and
 * satisfy the configured length requirements.
 *
 * After the password is changed, the session version is incremented
 * to support invalidation of previously issued authentication tokens.
 * A replacement session is issued to the requesting client.
 *
 * Request body:
 * - currentPassword: User's existing password.
 * - newPassword: Desired replacement password.
 *
 * Response (200):
 * - Confirmation that the password was changed.
 * - Updated authentication cookie.
 *
 * Errors:
 * - 400: New password is invalid or matches the existing password.
 * - 401: Current password is incorrect.
 * - 429: Rate limit exceeded.
 */
router.patch("/password", passwordLimiter, handle(async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};

    // bcrypt only uses the first 72 bytes of a password.
    // Check the UTF-8 byte length to prevent silent truncation.
    if (
        typeof newPassword !== "string" ||
        newPassword.length < 8 ||
        Buffer.byteLength(newPassword, "utf8") > 72
    ) {
        throw new AccountError(
            400,
            "New password must be at least 8 characters and at most 72 UTF-8 bytes"
        );
    }

    const user = await withAccountTransaction(
        req.user,
        async (db, current) => {
            // Confirm the user's identity before changing credentials.
            await verifyPassword(currentPassword, current);

            // Prevent the user from reusing their existing password.
            if (await bcrypt.compare(newPassword, current.password_hash)) {
                throw new AccountError(
                    400,
                    "Choose a different password"
                );
            }

            // Generate a password hash using a bcrypt cost factor of 10.
            const hash = await bcrypt.hash(newPassword, 10);

            // Store the new password hash and increment the session
            // version within the same database transaction.
            await db.execute(
                "UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?",
                [hash, current.id]
            ); [hash, current.id]

            // Provide the updated session version for token generation.
            return {
                ...current,
                session_version: Number(current.session_version) + 1
            };
        }
    );

    // Issue a replacement session after the transaction succeeds,
    // allowing the requesting client to remain authenticated.
    setSession(res, user);

    res.json({
        message: "Password changed"
    });
}));


// ============================================================
// Personal Data and Account Deletion
// ============================================================

/**
 * Deletes personal data associated with the authenticated user
 * and optionally deletes the user account itself.
 *
 * Both operations require verification of the current password.
 *
 * Personal data includes:
 * - User reviews.
 * - User media lists.
 * - Profile biography.
 * - Profile image.
 *
 * When removeAccount is false, the user's account credentials
 * and identity are retained.
 *
 * When removeAccount is true, the user record is also deleted
 * and the requesting client's authentication cookie is cleared.
 *
 * All database mutations occur within a single transaction to
 * prevent partially completed deletion operations.
 *
 * @param {Object} req - Express request containing the user and password.
 * @param {Object} res - Express response used to confirm deletion.
 * @param {boolean} removeAccount - Whether to delete the account itself.
 * @returns {Promise<void>} Resolves after deletion and response.
 * @throws {AccountError} If password verification fails.
 */
async function deleteData(req, res, removeAccount) {
    await withAccountTransaction(
        req.user,
        async (db, current) => {
            // Require password confirmation before deleting any data.
            await verifyPassword(req.body?.password, current);

            // Remove all reviews created by the user.
            await db.execute(
                "DELETE FROM reviews WHERE user_id = ?",
                [current.id]
            );

            // All three media list types are stored in the same table.
            await db.execute(
                "DELETE FROM user_media WHERE user_id = ?",
                [current.id]
            );

            if (removeAccount) {
                // Permanently remove the user account.
                // Associated reviews and media records have already
                // been removed to avoid foreign key conflicts.
                await db.execute(
                    "DELETE FROM users WHERE id = ?",
                    [current.id]
                );
            } else {
                // Remove profile information while preserving
                // the account and its login credentials.
                await db.execute(
                "UPDATE users SET bio = '', profile_image = NULL WHERE id = ?",
                [current.id]
            );
            }
        }
    );

    // Clear the authentication cookie only after successful
    // deletion of the entire account.
    if (removeAccount) {
        res.clearCookie("token", authCookieOptions());
    }

    res.json({
        message: removeAccount
            ? "Account deleted"
            : "Personal data deleted"
    });
}


/**
 * DELETE /data
 *
 * Deletes the authenticated user's personal data without deleting
 * their account or preventing them from continuing to use the site.
 *
 * Request body:
 * - password: Current account password.
 *
 * Response (200):
 * - Confirmation that personal data was deleted.
 *
 * Errors:
 * - 401: Current password is incorrect.
 * - 429: Rate limit exceeded.
 */
router.delete("/data", passwordLimiter, handle((req, res) =>
    deleteData(req, res, false)
));


/**
 * DELETE /
 *
 * Permanently deletes the authenticated user's account and
 * associated personal data, then clears the authentication cookie.
 *
 * Request body:
 * - password: Current account password.
 *
 * Response (200):
 * - Confirmation that the account was deleted.
 *
 * Errors:
 * - 401: Current password is incorrect.
 * - 429: Rate limit exceeded.
 */
router.delete("/", passwordLimiter, handle((req, res) =>
    deleteData(req, res, true)
));


// ============================================================
// Router Export
// ============================================================

export default router;