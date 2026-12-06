const API_BASE = import.meta.env.VITE_API_BASE ?? "";

async function readError(res, fallback) {
    const data = await res.json().catch(() => null);
    return data?.error || fallback;
}

// Load reviews for one title.
export async function loadReviews(mediaType, mediaId) {
    const query = new URLSearchParams({mediaType, mediaId});
    const res = await fetch(`${API_BASE}/reviews?${query}`, {credentials: "include"});
    if (!res.ok) {
        throw new Error(await readError(res, "Unable to load reviews."));
    }
    return res.json();
}

// Save a review as the logged-in user.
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

export async function loadMyReviews() {
    const res = await fetch(`${API_BASE}/reviews/mine`, {credentials: "include"});
    if (res.status === 401) throw new Error("Please log in to see your reviews.");
    if (!res.ok) throw new Error(await readError(res, "Unable to load your reviews."));
    return res.json();
}

export async function deleteReview(id) {
    const res = await fetch(`${API_BASE}/reviews/${id}`, {
        method: "DELETE",
        credentials: "include"
    });
    if (!res.ok) throw new Error(await readError(res, "Unable to delete review."));
}
