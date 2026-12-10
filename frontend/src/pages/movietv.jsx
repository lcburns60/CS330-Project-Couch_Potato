/**
 * movietv.jsx
 *
 * Movie and TV details page. Lets users view title information, cast, ratings,
 * watch options and prices, and reviews; manage favorites and watchlist entries;
 * and navigate to the review form. Records viewed titles for signed-in users.
 */

import React, {useEffect, useState} from "react";
import {Link, useLocation, useParams, useNavigate, useSearchParams} from "react-router-dom";

import ReviewCard from "../components/ReviewCard";
import TitlePrices from "../components/TitlePrices.jsx";
import {loadReviews} from "../utils/reviews";
import {tmdbRequest} from "../api/tmdbClient.js";
import {userMediaApi} from "../api/client.js";
import {useAuth} from "../context/AuthContext.jsx";
import useMediaLists from "../utils/useMediaLists.js";

import "./movietv.css";

// TMDB image base URL
const IMG_BASE_URL = "https://image.tmdb.org/t/p/w500";

// Load and render the selected title, reviews, pricing, and saved-list controls.
export default function MovieTv() {
    const {user} = useAuth();
    const userId = user?.id;
    const navigate = useNavigate();

    // get search parameters from the URL for type and id
    const [searchParams] = useSearchParams();
    const {slug} = useParams();
    const location = useLocation();
    const returnFromCard = typeof location.state?.discoveryReturn === "string";

    const type = location.pathname.startsWith("/shows") ? "tv" : "movie";
    const id = slug || searchParams.get("id") || "550"; // I put 550 in as a placeholder, it's █████ ████. Rule 1: You do not talk about █████ ████.

    // fetch media details from TMDB API based on type and id
    const [media, setMedia] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const {
    bookmarked,
    watchlisted,
    disabled: listsDisabled,
    message: listMessage,
    toggle: toggleMediaList
    } = useMediaLists(userId, type, id);
    const [showReviewForm, setShowReviewForm] = useState(false);
    const [showAllReviews, setShowAllReviews] = useState(false);
    const [message, setMessage] = useState("");

    // change review function so actually calls reviews
    // fetch reviews from the backend based on media type and id
    const [reviews, setReviews] = useState([]);
    const [reviewsLoading, setReviewsLoading] = useState(true);
    const [reviewsError, setReviewsError] = useState("");

    const [reviewTitle, setReviewTitle] = useState("");
    const [reviewRating, setReviewRating] = useState("5");
    const [reviewText, setReviewText] = useState("");

    // Fetch media details from TMDB API based on type and id
    useEffect(() => {
        // Prevent updating state after component unmounts
        let cancelled = false;

        // Fetch title details and record the view for an authenticated user.
        const fetchMedia = async () => {
            setLoading(true);
            setError("");

            try {
                // Determine which additional media details to request
                const extras =
                    type === "tv"
                        ? "credits,content_ratings,watch/providers"
                        : "credits,release_dates,watch/providers";

                // Fetch media details through the shared TMDB caller
                const data = await tmdbRequest(`${type}/${id}`, {
                    append_to_response: extras
                });

                if (!cancelled) {
                    setMedia(data);

                    // Record the viewed title for authenticated users.
                    if (userId) {
                        userMediaApi.recordView(type, id)
                            .catch(error => {
                                console.error("Error recording view:", error);
                            });
                    }
                }
            } catch (error) {
                if (!cancelled) 
                    {
                        setError(error.message);
                    }
            } finally {
                if (!cancelled)
                {
                    setLoading(false);
                }
            }
        };

        fetchMedia();

        // Prevent state updates after unmount
        return () => {
            cancelled = true;
        };
    }, [type, id, userId]);

    // fetch reviews from the backend based on media type and id
    useEffect(() => {
        let cancelled = false;
        setReviewsLoading(true);
        setReviewsError("");
        loadReviews(type, id)
            .then((data) => !cancelled && setReviews(data))
            .catch((err) => !cancelled && setReviewsError(err.message))
            .finally(() => !cancelled && setReviewsLoading(false));
        return () => {
            cancelled = true;
        };
    }, [type, id]);

    // extract and format media details for display
    const title = media?.title || media?.name || "Movie/Show name";
    const year = (media?.release_date || media?.first_air_date || "").slice(0, 4);
    const genres = media?.genres?.map((genre) => genre.name).join(", ");
    const cast = media?.credits?.cast
        ?.slice(0, 10)
        .map((actor) => actor.name)
        .join(", ");
    const tmdbScore = media?.vote_average ? `${media.vote_average.toFixed(1)} / 10` : "N/A";
    let maturityRating = "N/A";
    if (type === "tv") {
        const us = media?.content_ratings?.results?.find((r) => r.iso_3166_1 === "US");
        if (us?.rating) {
            maturityRating = us.rating;
        }
    } else {
        const us = media?.release_dates?.results?.find((r) => r.iso_3166_1 === "US");
        const cert = us?.release_dates?.find((d) => d.certification)?.certification;
        if (cert) {
            maturityRating = cert;
        }
    }

    const reviewQuery = new URLSearchParams({
        title,
        mediaType: type,
        mediaId: id,
        ...(media?.poster_path && {poster: `${IMG_BASE_URL}${media.poster_path}`})
    });

    // Validate and add an inline review to local state without saving it to the API.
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

        setReviews((currentReviews) => [newReview, ...currentReviews]);

        setReviewTitle("");
        setReviewRating("5");
        setReviewText("");
        setShowReviewForm(false);
        setShowAllReviews(true);
        setMessage("Your review was added!");
    }

    // add section to display pricing and maturity rating
    return (
        <main className="movie-tv-page">
            <div className="movie-return-controls">
                <button
                    type="button"
                    className="more-like-button"
                    onClick={() => returnFromCard ? navigate(-1) : navigate("/search")}
                >
                    {returnFromCard ? "← Back to results" : "← Browse titles"}
                </button>
            </div>
            <div className="movie-tv-layout">
                <section className="movie-poster-column">
                    <div className="movie-poster">
                        {media?.poster_path ? (
                            <img
                                src={`${IMG_BASE_URL}${media.poster_path}`}
                                alt={`${title} poster`}
                            />
                        ) : (
                            <span>Poster</span>
                        )}
                    </div>

                    <h2 className="movie-title">{title}</h2>

                    <div className="movie-action">
                        <button
                            type="button"
                            className={`round-action ${bookmarked ? "selected" : ""}`}
                            aria-label="Toggle favorites"
                            aria-pressed={bookmarked}
                            disabled={listsDisabled || loading || Boolean(error)}
                            onClick={() => toggleMediaList("favorite")}
                        >
                            <span className="bookmark-symbol">
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                        d="M8 5.5h8v13l-4-3.4-4 3.4z"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="1.6"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                            </span>
                        </button>

                        <p>
                            Don’t lose your favorites between the cushions! Bookmark to save them to
                            your library!
                        </p>
                    </div>

                    <div className="movie-action">
                        <button
                            type="button"
                            className={`round-action ${watchlisted ? "selected" : ""}`}
                            aria-label="Toggle watchlist"
                            aria-pressed={watchlisted}
                            disabled={listsDisabled || loading || Boolean(error)}
                            onClick={() => toggleMediaList("watchlist")}
                        >
                            <span className="clock-symbol">◷</span>
                        </button>

                        <p>Planning for a future watch? Save it to your watchlist!</p>
                    </div>
                    {listMessage && (
                        <p className="movie-status" role="status">
                            {listMessage}
                        </p>
                    )}
                </section>

                <section className="movie-info-column">
                    <div className="movie-info">
                        <h1>Movie/TV Info</h1>

                        {/* Movie details section */}
                        {loading ? <p>Loading...</p> : null}
                        {error && <p>{error}</p>}

                        <p>
                            <strong>Maturity Rating:</strong> {maturityRating}
                        </p>
                        <p>
                            <strong>Rating:</strong> {tmdbScore}
                        </p>
                        <p>
                            <strong>Genre:</strong> {genres}
                        </p>
                        <p>
                            <strong>Release Year:</strong> {year}
                        </p>
                        <p>
                            <strong>Synopsis:</strong> {media?.overview}
                        </p>
                        <p>
                            <strong>Cast:</strong> {cast}
                        </p>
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
                        {reviewsLoading && <p>Loading reviews...</p>}
                        {reviewsError && <p>{reviewsError}</p>}
                        {!reviewsLoading && !reviewsError && reviews.length === 0 && (
                            <p>No reviews yet, be the first to write one!</p>
                        )}
                        {reviews
                            .slice(0, showAllReviews ? reviews.length : 3)
                            .map((review, index) => (
                                <ReviewCard
                                    key={review.id}
                                    review={review}
                                    variant={index === 0 ? "featured" : "compact"}
                                />
                            ))}
                    </div>

                    {showReviewForm && (
                        <form className="review-form" onSubmit={submitReview}>
                            <h3>Write a Review</h3>

                            <label htmlFor="review-title">Review title</label>
                            <input
                                id="review-title"
                                value={reviewTitle}
                                onChange={(event) => setReviewTitle(event.target.value)}
                                required
                            />

                            <label htmlFor="review-rating">Rating</label>
                            <select
                                id="review-rating"
                                value={reviewRating}
                                onChange={(event) => setReviewRating(event.target.value)}
                            >
                                <option value="5">5 stars</option>
                                <option value="4">4 stars</option>
                                <option value="3">3 stars</option>
                                <option value="2">2 stars</option>
                                <option value="1">1 star</option>
                            </select>

                            <label htmlFor="review-text">Your review</label>
                            <textarea
                                id="review-text"
                                rows="4"
                                value={reviewText}
                                onChange={(event) => setReviewText(event.target.value)}
                                required
                            />

                            <button type="submit">Submit Review</button>
                            <button type="button" onClick={() => setShowReviewForm(false)}>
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
                        <Link
                            to={`/${type === "tv" ? "shows" : "movies"}/${id}/reviews/new?${reviewQuery}`}
                        >
                            + Post
                        </Link>

                        <button
                            type="button"
                            onClick={() => {
                                setShowAllReviews(!showAllReviews);
                            }}
                        >
                            {showAllReviews ? "Show Less" : "See More Reviews"}
                        </button>
                    </div>
                </section>
                <section className="movie-prices" aria-label="Watch options and pricing">
                    <TitlePrices tmdbId={id} mediaType={type === "tv" ? "show" : "movie"} />
                </section>
            </div>
        </main>
    );
}
