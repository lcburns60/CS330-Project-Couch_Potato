/**
 * reviews.js
 *
 * Provides shared API utilities for retrieving, submitting, and deleting
 * user reviews through the application's backend.
 *
 * Supports retrieving reviews for individual media titles and retrieving
 * all reviews submitted by the authenticated user. Includes browser-managed
 * authentication credentials with each request and provides descriptive
 * error messages when requests fail.
 *
 * Configuration: VITE_API_BASE specifies the backend base URL.
 *
 * Public interface:
 *   loadReviews   - Retrieves reviews for a specific media title.
 *   saveReview    - Submits a review as the authenticated user.
 *   loadMyReviews - Retrieves the authenticated user's reviews.
 *   deleteReview  - Deletes a review by its identifier.
 * 
 * Should eventually be refactored to use the shared apiRequest() helper in api/client.js.
 */

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

/**
 * Extracts an error message from an HTTP response.
 *
 * @param {Response} res - HTTP response.
 * @param {string} fallback - Default message if no API error is available.
 * @returns {Promise<string>} API error message or fallback message.
 */
async function readError(res, fallback) {
    const data = await res.json().catch(() => null);
    return data?.error || fallback;
}

/**
 * Retrieves reviews associated with a specific media title.
 *
 * Endpoint: GET /reviews
 *
 * @param {string} mediaType - Media type: "movie" or "tv".
 * @param {number|string} mediaId - TMDB media identifier.
 * @returns {Promise<Object[]>} Reviews associated with the title.
 * @throws {Error} If review retrieval fails.
 */
export async function loadReviews(mediaType, mediaId) {
    const query = new URLSearchParams({mediaType, mediaId});
    const res = await fetch(`${API_BASE}/reviews?${query}`, {credentials: "include"});
    if (!res.ok) {
        throw new Error(await readError(res, "Unable to load reviews."));
    }
    return res.json();
}

/**
 * Submits a review as the authenticated user.
 *
 * Endpoint: POST /reviews
 *
 * @param {Object} review - Review submission data.
 * @param {string} review.mediaType - Media type: "movie" or "tv".
 * @param {number|string} review.mediaId - TMDB media identifier.
 * @param {string} review.mediaTitle - Name of the reviewed movie or show.
 * @param {string} review.title - Review heading.
 * @param {number} review.rating - User-assigned rating.
 * @param {string} review.text - Review body.
 * @returns {Promise<Object>} Backend response containing submission data.
 * @throws {Error} If authentication or review submission fails.
 */
export async function saveReview({mediaType, mediaId, mediaTitle, title, rating, text}) {
    const res = await fetch(`${API_BASE}/reviews`, {
        method: "POST",
        credentials: "include",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({mediaType, mediaId, mediaTitle, title, rating, text})
    });
    if (res.status === 401) {
        throw new Error("Please log in to submit a review.");
    }
    if (!res.ok) {
        throw new Error(await readError(res, "Unable to save review."));
    }
    return res.json();
}

/**
 * Retrieves reviews submitted by the currently authenticated user.
 *
 * Endpoint: GET /reviews/mine
 *
 * @returns {Promise<Object[]>} Reviews belonging to the current user.
 * @throws {Error} If authentication or review retrieval fails.
 */
export async function loadMyReviews() {
    const res = await fetch(`${API_BASE}/reviews/mine`, {credentials: "include"});
    if (res.status === 401) throw new Error("Please log in to see your reviews.");
    if (!res.ok) throw new Error(await readError(res, "Unable to load your reviews."));
    return res.json();
}

/**
 * Requests deletion of an existing review.
 *
 * Endpoint: DELETE /reviews/:id
 *
 * @param {number|string} id - Review identifier in the application database.
 * @returns {Promise<void>} Resolves after successful deletion.
 * @throws {Error} If review deletion fails.
 */
export async function deleteReview(id) {
    const res = await fetch(`${API_BASE}/reviews/${id}`, {
        method: "DELETE",
        credentials: "include"
    });
    if (!res.ok) throw new Error(await readError(res, "Unable to delete review."));
}