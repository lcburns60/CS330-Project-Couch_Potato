import {useEffect, useState} from "react";
import {Link} from "react-router-dom";

import Icon from "../components/Icon";
import ReviewCard from "../components/ReviewCard";
import {deleteReview as deleteReviewRequest, loadMyReviews} from "../utils/reviews";
import {useAuth} from "../context/AuthContext.jsx";

import "./profile.css";

// Read saved reviews from localStorage
//function loadReviews() {
//    try {
//        const saved = JSON.parse(localStorage.getItem("reviews"));
//        return Array.isArray(saved) ? saved : [];
//    } catch {
//        return [];
//    }
//}

// Read saved profile or use default profile
function loadProfile() {
    const fallback = {
        username: "bobbyhill",
        bio: "Hi my name is bobby hill i'm 11 years old and live in texas and i want to be a prop comic when i grow up"
    };
    try {
        const {username} = useAuth();

        const profilePath = user
            ? `/profile/${encodeURIComponent(user.username)}`
            : "/login";
    } catch {
        return fallback;
    }
}

export default function ProfilePage() {
    const [profile, setProfile] = useState(loadProfile);
    const [editing, setEditing] = useState(false);

    // Reviews can now be updated and deleted
    // Reviews come from the API (newest first)
    const [reviews, setReviews] = useState([]);
    const [reviewsError, setReviewsError] = useState("");

    useEffect(() => {
        let cancelled = false;
        loadMyReviews()
            .then((data) => !cancelled && setReviews(data))
            .catch((err) => !cancelled && setReviewsError(err.message));
        return () => {
            cancelled = true;
        };
    }, []);

    // Controls whether all reviews are displayed
    const [showAllReviews, setShowAllReviews] = useState(false);

    // Show four reviews unless See All is selected
    const visibleReviews = showAllReviews ? reviews : reviews.slice(0, 4);

    // Save profile changes
    function toggleEdit() {
        if (editing) {
            localStorage.setItem("profile", JSON.stringify(profile));
        }
        setEditing(!editing);
    }

    // Delete review after confirmation
    async function deleteReview(id) {
        if (!window.confirm("Are you sure you want to delete this review?")) return;
        try {
            await deleteReviewRequest(id);
            setReviews((current) => current.filter((r) => r.id !== id));
        } catch (err) {
            setReviewsError(err.message);
        }
    }

    return (
        <main className="account-page">
            {/* LEFT COLUMN: PROFILE */}
            <section className="profile">
                <div className="profile-top">
                    <div className="avatar">
                        <img src="/img/bobbyhill.jpg" alt="" />
                    </div>
                    <div className="profile-info">
                        {editing ? (
                            <input
                                className="name-input"
                                value={profile.username}
                                onChange={(e) =>
                                    setProfile({
                                        ...profile,
                                        username: e.target.value
                                    })
                                }
                            />
                        ) : (
                            <h1>{profile.username}</h1>
                        )}
                        <div className="btn-row">
                            <button type="button" onClick={toggleEdit}>
                                {editing ? "Save Profile" : "Edit Profile"}
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    if (editing)
                                        localStorage.setItem("profile", JSON.stringify(profile));
                                    setEditing(!editing);
                                }}
                            >
                                {editing ? "Save Profile" : "Edit Profile"}
                            </button>
                        </div>
                    </div>
                </div>

                {/* PROFILE BIO */}
                <div className="bio-box">
                    {editing ? (
                        <textarea
                            value={profile.bio}
                            onChange={(e) =>
                                setProfile({
                                    ...profile,
                                    bio: e.target.value
                                })
                            }
                        />
                    ) : (
                        <div className="bio-text">{profile.bio}</div>
                    )}
                </div>

                {/* SEARCH PERSONAL LIBRARY */}
                <button type="button">Search Personal Library</button>

                {/* ACCOUNT DETAILS */}
                <div className="account-details">
                    <span className="help" aria-label="Help">
                        ?
                    </span>

                    <button type="button">Account Details</button>
                </div>
            </section>

            {/* RIGHT COLUMN: REVIEWS */}
            <section className="scroll">
                <div className="scroll-top">
                    <h2>Your Reviews</h2>
                </div>
                {/* scrollable review list!*/}
                <div className="scroll-body">
                    {reviewsError && <p className="error">{reviewsError}</p>}
                    {visibleReviews.map((r, i) => {
                        // Find original position in saved reviews
                        return (
                            <div className="review-card" key={r.id}>
                                {/* TRASH-CAN DELETE BUTTON */}
                                <button
                                    type="button"
                                    className="delete-review-btn"
                                    onClick={() => deleteReview(r.id)}
                                    aria-label="Delete review"
                                    title="Delete review"
                                >
                                    <Icon name="trash" />
                                </button>

                                <div>
                                    {/* Show/movie name and review title */}
                                    <strong>
                                        {r.show || r.movie || r.showName || "Movie/TV Show"}
                                    </strong>
                                    {": "}
                                    {r.title || "Untitled Review"}

                                    {/* Star rating */}
                                    <div className="stars">
                                        {"★".repeat(
                                            Math.max(0, Math.min(5, Number(r.rating) || 0))
                                        )}

                                        {"☆".repeat(
                                            5 - Math.max(0, Math.min(5, Number(r.rating) || 0))
                                        )}
                                    </div>
                                    {/* Date watched */}
                                    {r.date && (
                                        <p className="review-date">Date watched: {r.date}</p>
                                    )}

                                    {/* Spoiler warning */}
                                    {r.spoilers && (
                                        <p className="spoiler-warning">⚠ Contains spoilers</p>
                                    )}

                                    {/* Review body */}
                                    <p className="review-body">
                                        {r.body ||
                                            r.text ||
                                            r.reviewText ||
                                            "No review text available."}
                                    </p>

                                    {/* Review tags */}
                                    {Array.isArray(r.tags) && r.tags.length > 0 && (
                                        <p className="review-tags">Tags: {r.tags.join(", ")}</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                    {/* EMPTY PROFILE MESSAGE */}
                    {reviews.length === 0 && !reviewsError && (
                        <p className="review-body">You have not posted any reviews yet.</p>
                    )}
                </div>
                <div className="scroll-curl" />
                {/* SEE ALL / SEE LESS BUTTON */}
                {reviews.length > 4 && (
                    <button
                        type="button"
                        className="reviews-toggle"
                        onClick={() => setShowAllReviews((previous) => !previous)}
                        aria-expanded={showAllReviews}
                    >
                        {showAllReviews ? "See Less ▲" : "See All Reviews ▼"}
                    </button>
                )}
                {/* POST BUTTON 
                <Link to="/show/buffy-the-vampire-slayer/reviews" className="btn post-btn">
                    + Post
                </Link>
                */}
            </section>
        </main>
    );
}
