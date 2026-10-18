
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./movietv.css";

export default function MovieTv() {
    const navigate = useNavigate();

    const [bookmarked, setBookmarked] = useState(false);
    const [watchlisted, setWatchlisted] = useState(false);
    const [showReviewForm, setShowReviewForm] = useState(false);
    const [showAllReviews, setShowAllReviews] = useState(false);
    const [message, setMessage] = useState("");

    const [reviews, setReviews] = useState([
        {
            id: 1,
            name: "Bobby Hill",
            title: "Amazing Show!",
            rating: 5,
            date: "January 19th, 1998",
            text: "This show is really cool i really relate to the kids they like have lots of fun and stuff and then I thought wow I should really go to couch potato to write a review."
        },
        {
            id: 2,
            name: "Another Viewer",
            title: "Another Review",
            rating: 4,
            date: "February 12th, 2026",
            text: "A really enjoyable show with memorable characters."
        },
        {
            id: 3,
            name: "Movie Fan",
            title: "Another Review",
            rating: 5,
            date: "March 5th, 2026",
            text: "Definitely worth watching. I would recommend it."
        }
    ]);

    const [reviewTitle, setReviewTitle] = useState("");
    const [reviewRating, setReviewRating] = useState("5");
    const [reviewText, setReviewText] = useState("");

    function submitReview(event) {
        event.preventDefault();

        if (!reviewTitle.trim() || !reviewText.trim()) {
            setMessage("Please complete all review fields.");
            return;
        }

        const newReview = {
            id: Date.now(),
            name: "You",
            title: reviewTitle.trim(),
            rating: Number(reviewRating),
            date: new Date().toLocaleDateString(),
            text: reviewText.trim()
        };

        setReviews((currentReviews) => [
            newReview,
            ...currentReviews
        ]);

        setReviewTitle("");
        setReviewRating("5");
        setReviewText("");
        setShowReviewForm(false);
        setShowAllReviews(true);
        setMessage("Your review was added!");
    }

    return (
        <main className="movie-tv-page">
            <div className="movie-tv-layout">

                <section className="movie-poster-column">
                    <div className="movie-poster">
                        <span>Poster</span>
                    </div>

                    <h2 className="movie-title">
                        Movie/Show name
                    </h2>

                    <div className="movie-action">
                        <button
                            type="button"
                            className={`round-action ${bookmarked ? "selected" : ""}`}
                            aria-label="Toggle favorites"
                            aria-pressed={bookmarked}
                            onClick={() => {
                                setBookmarked(!bookmarked);
                                setMessage(
                                    bookmarked
                                        ? "Removed from your favorites."
                                        : "Added to your favorites!"
                                );
                            }}
                        >
                            <span className="bookmark-symbol">♧</span>
                        </button>

                        <p>
                            Don’t lose your favorites between the cushions!
                            Bookmark to save them to your library!
                        </p>
                    </div>

                    <div className="movie-action">
                        <button
                            type="button"
                            className={`round-action ${watchlisted ? "selected" : ""}`}
                            aria-label="Toggle watchlist"
                            aria-pressed={watchlisted}
                            onClick={() => {
                                setWatchlisted(!watchlisted);
                                setMessage(
                                    watchlisted
                                        ? "Removed from your watchlist."
                                        : "Added to your watchlist!"
                                );
                            }}
                        >
                            <span className="clock-symbol">◷</span>
                        </button>

                        <p>
                            Planning for a future watch? Save it to your
                            watchlist!
                        </p>
                    </div>
                </section>

                <section className="movie-info-column">
                    <div className="movie-info">
                        <h1>Movie/TV Info</h1>

                        <p><strong>Rating:</strong></p>
                        <p><strong>Genre:</strong></p>
                        <p><strong>Release Year:</strong></p>
                        <p><strong>Synopsis:</strong></p>
                        <p><strong>Cast:</strong></p>
                    </div>

                    <button
                        type="button"
                        className="more-like-button"
                        onClick={() => navigate("/search")}
                    >
                        More like this
                    </button>
                </section>

                <section className="movie-reviews-column">
                    <div className="reviews-list">
                        {reviews
                            .slice(0, showAllReviews ? reviews.length : 3)
                            .map((review, index) => (
                                <article
                                    className={`review-card ${
                                        index === 0 ? "featured-review" : ""
                                    }`}
                                    key={review.id}
                                >
                                    {index === 0 && (
                                        <div className="review-user">
                                            <div className="review-avatar">
                                                <span>●</span>
                                                <span>◡</span>
                                            </div>

                                            <div className="review-user-details">
                                                <span>{review.name}</span>
                                                <span className="review-stars">
                                                    {"★".repeat(review.rating)}
                                                    {"☆".repeat(5 - review.rating)}
                                                </span>
                                            </div>

                                            <h3>{review.title}</h3>
                                        </div>
                                    )}

                                    {index !== 0 && (
                                        <h3 className="simple-review-title">
                                            {review.title}
                                        </h3>
                                    )}

                                    {index === 0 && (
                                        <p className="review-date">
                                            {review.date}
                                        </p>
                                    )}

                                    <p className="review-text">
                                        {review.text}
                                    </p>
                                </article>
                            ))}
                    </div>

                    {showReviewForm && (
                        <form
                            className="review-form"
                            onSubmit={submitReview}
                        >
                            <h3>Write a Review</h3>

                            <label htmlFor="review-title">
                                Review title
                            </label>
                            <input
                                id="review-title"
                                value={reviewTitle}
                                onChange={(event) =>
                                    setReviewTitle(event.target.value)
                                }
                                required
                            />

                            <label htmlFor="review-rating">
                                Rating
                            </label>
                            <select
                                id="review-rating"
                                value={reviewRating}
                                onChange={(event) =>
                                    setReviewRating(event.target.value)
                                }
                            >
                                <option value="5">5 stars</option>
                                <option value="4">4 stars</option>
                                <option value="3">3 stars</option>
                                <option value="2">2 stars</option>
                                <option value="1">1 star</option>
                            </select>

                            <label htmlFor="review-text">
                                Your review
                            </label>
                            <textarea
                                id="review-text"
                                rows="4"
                                value={reviewText}
                                onChange={(event) =>
                                    setReviewText(event.target.value)
                                }
                                required
                            />

                            <button type="submit">Submit Review</button>
                            <button
                                type="button"
                                onClick={() => setShowReviewForm(false)}
                            >
                                Cancel
                            </button>
                        </form>
                    )}

                    {message && (
                        <p className="movie-status" role="status">
                            {message}
                        </p>
                    )}

                    <div className="review-controls">
                        <button
                            type="button"
                            onClick={() => setShowReviewForm(true)}
                        >
                            + Post
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setShowAllReviews(!showAllReviews);
                            }}
                        >
                            {showAllReviews
                                ? "Show Less"
                                : "See More Reviews"}
                        </button>
                    </div>
                </section>
            </div>

            <footer className="movie-tv-footer">
                Movie/TV Show
            </footer>
        </main>
    );
}
