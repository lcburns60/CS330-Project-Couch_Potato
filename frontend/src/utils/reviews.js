export const REVIEWS_KEY = "reviews";

export function normalizeReview(review = {}) {
    return {
        show: String(review.show || "Unknown show"),
        title: String(review.title || ""),
        body: String(review.body || review.text || ""),
        tags: Array.isArray(review.tags) ? review.tags : [],
        spoilers: Boolean(review.spoilers),
        date: review.date || null,
        rating: Math.min(5, Math.max(0, Number(review.rating) || 0)),
        createdAt: review.createdAt || new Date().toISOString()
    };
}

export function loadReviews() {
    try {
        const value = JSON.parse(localStorage.getItem(REVIEWS_KEY) || "[]");
        return Array.isArray(value) ? value.map(normalizeReview) : [];
    } catch {
        return [];
    }
}

export function saveReview(review) {
    const reviews = [...loadReviews(), normalizeReview(review)];
    try {
        localStorage.setItem(REVIEWS_KEY, JSON.stringify(reviews));
        return reviews;
    } catch {
        throw new Error("Unable to save review. Please check your browser settings.");
    }
}
