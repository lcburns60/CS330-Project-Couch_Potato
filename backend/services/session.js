/**
 * session.js
 *
 * Provides shared utilities for creating authentication sessions
 * and controlling which user information is returned to the frontend.
 *
 * Exports:
 * - setSession(res, user): Generate a JWT and set the authentication cookie.
 * - publicUser(user): Return user information permitted in API responses.
 */

import jwt from "jsonwebtoken";

import config from "../config/env.js";
import { authCookieOptions } from "../config/cookies.js";


/**
 * Creates an authentication token and stores it in a response cookie.
 *
 * @param {Object} res - Express response object.
 * @param {Object} user - User record containing ID and session version.
 * @returns {void}
 */
export function setSession(res, user) {
    // Include the session version to support invalidation of previously
    // issued tokens following password changes.
    const token = jwt.sign(
        {
            id: user.id,
            sv: Number(user.session_version)
        },
        config.jwtSecret,
        {
            algorithm: "HS256",
            expiresIn: 3600
        }
    );

    // Apply centralized cookie settings and match the cookie's
    // lifetime to the JWT expiration time (one hour).
    res.cookie("token", token, {
        ...authCookieOptions(),
        maxAge: 3600000
    });
}


/**
 * Extracts user information permitted in API responses, preventing
 * sensitive fields such as password hashes from reaching the frontend.
 *
 * @param {Object} user - Database user record.
 * @returns {Object} User ID, username, and email address.
 */
export function publicUser(user) {
    return {
        id: user.id,
        username: user.username,
        email: user.email
    };
}