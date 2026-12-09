/**
 * client.js — Shared backend API client.
 *
 * Provides the common HTTP request helper and the frontend interfaces for
 * authentication, recently viewed media, saved lists, and account settings.
 * React pages and contexts should use these interfaces instead of duplicating
 * backend URLs or request handling.
 *
 * Public API:
 *   ApiError     - Error containing an unsuccessful HTTP response's details.
 *   apiRequest   - Sends requests to the application's backend.
 *   authApi      - Checks sessions and handles login, logout, and registration.
 *   userMediaApi - Manages viewing history and saved media lists.
 *   accountApi   - Reads and modifies the authenticated user's account.
 *
 * Configuration: VITE_API_BASE is the backend base URL, not a secret.
 * Authentication: Requests include browser-managed credentials (such as cookies).
 * Responses: JSON or text, depending on the response Content-Type header.
 */

// Remove a trailing slash so endpoint paths can begin with a single slash.
const API_URL = import.meta.env.VITE_API_BASE.replace(/\/$/, "");

if (!API_URL) {
    throw new Error("Missing required environment variable: VITE_API_BASE");
}

/**
 * Represents a backend response with an unsuccessful HTTP status.
 * Network failures and response-parsing failures are not wrapped in this class.
 */
export class ApiError extends Error {
    /**
     * Creates an error that preserves the HTTP status and response body.
     *
     * @param {string} message Backend error message or fallback message.
     * @param {number} status HTTP response status code.
     * @param {*} data Parsed JSON or text response body.
     */
    constructor(message, status, data) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.data = data;
    }
}

/**
 * Sends an HTTP request to the application backend and parses its response.
 * Caller-supplied headers can override the default Content-Type header.
 * @param {string} path Backend-relative endpoint beginning with a slash.
 * @param {Object} [options={}] Fetch options, with support for JSON body objects.
 * @param {string} [options.method] HTTP method; defaults to GET via fetch.
 * @param {*} [options.body] Body to send as a string or serialize as JSON.
 * @param {Object} [options.headers] Additional request headers as a plain object.
 * @param {AbortSignal} [options.signal] Signal used to cancel the request.
 * @returns {Promise<*>} Parsed JSON or text returned by the backend.
 * @throws {ApiError} If the parsed response has an unsuccessful HTTP status.
 * @throws {Error} If fetching or parsing the response fails.
 */
export async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        // Include session cookies even when the frontend and backend use different origins.
        credentials: "include",
        // Set the JSON header for a truthy body; explicit headers take precedence.
        headers: {
            ...(options.body ? {"Content-Type": "application/json"} : {}),
            ...options.headers
        },
        // Leave strings as-is to avoid double-encoding JSON supplied by a caller.
        body:
            options.body && typeof options.body !== "string"
                ? JSON.stringify(options.body)
                : options.body
    });
    // Parse the response according to its advertised content type.
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("json") ? await response.json() : await response.text();
    // Preserve backend error details for callers that handle specific status codes.
    if (!response.ok) {
        const message = typeof data === "object" && data?.error ? data.error : "Request failed";
        throw new ApiError(message, response.status, data);
    }
    return data;
}

/**
 * Authentication endpoints for the current browser session.
 * All methods return the promise from apiRequest and propagate its errors.
 */
export const authApi = {
    /**
     * Checks the current session (GET /auth/test).
     * @returns {Promise<*>} The parsed backend response.
     */
    session: () => apiRequest("/auth/test"),
    /**
     * Submits login credentials (POST /auth/login).
     *
     * @param {Object} credentials Login credentials expected by the backend.
     * @returns {Promise<*>} The parsed backend response.
     */
    login: (credentials) => apiRequest("/auth/login", {method: "POST", body: credentials}),
    /**
     * Ends the current session (POST /auth/logout).
     * @returns {Promise<*>} The parsed backend response.
     */
    logout: () => apiRequest("/auth/logout", {method: "POST"}),
    /**
     * Submits new-account details (POST /auth/register).
     *
     * @param {Object} details Registration details expected by the backend.
     * @returns {Promise<*>} The parsed backend response.
     */
    register: (details) => apiRequest("/auth/register", {method: "POST", body: details})
};

/**
 * Recently viewed media and saved-list endpoints for the authenticated user.
 * All methods return the promise from apiRequest and propagate its errors.
 */
export const userMediaApi = {
    /**
     * Retrieves the current user’s recently viewed media (GET /user-media/recent).
     *
     * @param {AbortSignal} [signal] Optional request cancellation signal.
     * @returns {Promise<*>} The parsed backend response.
     */
    getRecent: (signal) =>
        apiRequest("/user-media/recent", {signal}),

    /**
     * Records a viewed title (POST /user-media/recent).
     *
     * @param {string} mediaType Media type expected by the user-media API.
     * @param {number|string} mediaId TMDB identifier of the viewed title.
     * @returns {Promise<*>} The parsed backend response.
     */
    recordView: (mediaType, mediaId) =>
        apiRequest("/user-media/recent", {
            method: "POST",
            body: {
                mediaType,
                mediaId
            }
        }),

    /**
     * Retrieves a saved list (GET /user-media/lists/:listType).
     *
     * @param {string} listType Saved list identifier expected by the backend.
     * @param {AbortSignal} [signal] Optional request cancellation signal.
     * @returns {Promise<*>} The parsed backend response.
     */
    getList: (listType, signal) =>
        apiRequest(`/user-media/lists/${listType}`, {
            signal
        }),

    /**
     * Checks the saved-list membership of a title (GET /user-media/membership/:mediaType/:mediaId).
     *
     * @param {string} mediaType Media type expected by the user-media API.
     * @param {number|string} mediaId TMDB identifier of the title.
     * @param {AbortSignal} [signal] Optional request cancellation signal.
     * @returns {Promise<*>} The parsed backend response.
     */
    getMembership: (mediaType, mediaId, signal) =>
        apiRequest(
            `/user-media/membership/${mediaType}/${mediaId}`,
            {signal}
        ),

    /**
     * Adds a title to a saved list (PUT /user-media/lists/:listType/:mediaType/:mediaId).
     *
     * @param {string} listType Destination saved list identifier.
     * @param {string} mediaType Media type expected by the user-media API.
     * @param {number|string} mediaId TMDB identifier of the title.
     * @returns {Promise<*>} The parsed backend response.
     */
    addToList: (listType, mediaType, mediaId) =>
        apiRequest(
            `/user-media/lists/${listType}/${mediaType}/${mediaId}`,
            {method: "PUT"}
        ),

    /**
     * Removes a title from a saved list (DELETE /user-media/lists/:listType/:mediaType/:mediaId).
     *
     * @param {string} listType Saved list identifier.
     * @param {string} mediaType Media type expected by the user-media API.
     * @param {number|string} mediaId TMDB identifier of the title.
     * @returns {Promise<*>} The parsed backend response.
     */
    removeFromList: (listType, mediaType, mediaId) =>
        apiRequest(
            `/user-media/lists/${listType}/${mediaType}/${mediaId}`,
            {method: "DELETE"}
        )
};

/**
 * Account and profile endpoints for the authenticated user, never a supplied user ID.
 * All methods return the promise from apiRequest and propagate its errors.
 * Account data and account deletion are distinct backend operations.
 */
export const accountApi = {
    /**
     * Retrieves the current user’s profile (GET /account/profile).
     *
     * @param {AbortSignal} [signal] Optional request cancellation signal.
     * @returns {Promise<*>} The parsed backend response.
     */
    getProfile: (signal) => apiRequest("/account/profile", {signal}),
    /**
     * Updates the current user’s biography (PATCH /account/profile).
     *
     * @param {string} bio New biography text.
     * @returns {Promise<*>} The parsed backend response.
     */
    updateBio: (bio) => apiRequest("/account/profile", {
        method: "PATCH", body: {bio}
    }),
    /**
     * Updates the current user’s avatar (PUT /account/avatar).
     *
     * @param {string} imageDataUrl Image encoded as a data URL.
     * @returns {Promise<*>} The parsed backend response.
     */
    updateAvatar: (imageDataUrl) => apiRequest("/account/avatar", {
        method: "PUT", body: {imageDataUrl}
    }),
    /**
     * Removes the current user’s avatar (DELETE /account/avatar).
     * @returns {Promise<*>} The parsed backend response.
     */
    removeAvatar: () => apiRequest("/account/avatar", {method: "DELETE"}),
    /**
     * Updates the current user’s username (PATCH /account/username).
     *
     * @param {string} username Requested new username.
     * @returns {Promise<*>} The parsed backend response.
     */
    changeUsername: (username) => apiRequest("/account/username", {
        method: "PATCH", body: {username}
    }),
    /**
     * Changes the current user’s password (PATCH /account/password).
     *
     * @param {string} currentPassword Existing password for verification.
     * @param {string} newPassword Requested new password.
     * @returns {Promise<*>} The parsed backend response.
     */
    changePassword: (currentPassword, newPassword) => apiRequest("/account/password", {
        method: "PATCH", body: {currentPassword, newPassword}
    }),
    /**
     * Requests deletion of the current user’s stored data (DELETE /account/data).
     *
     * @param {string} password Password supplied for verification.
     * @returns {Promise<*>} The parsed backend response.
     */
    clearData: (password) => apiRequest("/account/data", {
        method: "DELETE", body: {password}
    }),
    /**
     * Requests deletion of the current user’s account (DELETE /account).
     *
     * @param {string} password Password supplied for verification.
     * @returns {Promise<*>} The parsed backend response.
     */
    deleteAccount: (password) => apiRequest("/account", {
        method: "DELETE", body: {password}
    })
};
