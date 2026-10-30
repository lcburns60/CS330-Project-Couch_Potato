import {useState} from "react";
import {Link} from "react-router-dom";

import ReviewCard from "../components/ReviewCard";
import {loadReviews} from "../utils/reviews";

import "./profile.css";

import "./profile.css";

// Read saved reviews from localStorage
function loadReviews() {
    try {
        const saved = JSON.parse(localStorage.getItem("reviews"));
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

// Read the saved profile, or use the default profile
function loadProfile() {
    const fallback = {
        username: "bobbyhill",
        bio: "Hi my name is bobby hill i'm 11 years old and live in texas and i want to be a prop comic when i grow up"
    };

    try {
        return JSON.parse(localStorage.getItem("profile")) || fallback;
    } catch {
        return fallback;
    }
}

export default function ProfilePage() {
    const [profile, setProfile] = useState(loadProfile);
    const [editing, setEditing] = useState(false);
    const reviews = loadReviews().slice(-4).reverse();
    return (
        <main className="account-page">
    const [reviews] = useState(loadReviews);

    // NEW: Controls whether all reviews are displayed
    const [showAllReviews, setShowAllReviews] = useState(false);

    // NEW: Display newest reviews first
    const latest = [...reviews].reverse();

    // NEW: Show only four until See All is clicked
    const visibleReviews = showAllReviews ? latest : latest.slice(0, 4);

    // Save profile changes
    function toggleEdit() {
        if (editing) {
            localStorage.setItem("profile", JSON.stringify(profile));
        }

        setEditing(!editing);
    }

    return (
        <main className="account-page">
            {/* Left column: profile */}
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
                            <button type="button" className="btn" onClick={toggleEdit}>
                                {editing ? "Save Profile" : "Edit Profile"}
                            </button>

                            <button
                                type="button"
                                className="btn"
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

                {/* Profile bio */}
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
                <button type="button" className="btn wide">
                    Search Personal Library
                </button>

                <div className="account-details">
                    <span className="help" aria-label="Help">
                        ?
                    </span>

                    <button type="button" className="btn">
                        Account Details
                    </button>
                </div>
            </section>

            {/* Right column: reviews */}
            <section className="scroll">
                <div className="scroll-top">
                    <h2>Your Reviews</h2>
                </div>
                <div className="scroll-body">
                    {[0, 1, 2, 3].map((index) =>
                        reviews[index] ? (
                            <ReviewCard
                                key={reviews[index].createdAt || index}
                                review={reviews[index]}
                            />
                        ) : (
                            <div className="review-card" key={index}>
                                Insert Review Here
                            </div>
                        )
                    )}
                    {slots.map((r, i) => (
                        <div className="review-card" key={i}>
                            {r ? (
                                <div>
                                    {/* Show name and review title */}
                                    <strong>
                                        {r.show || r.movie || r.showName || "Movie/TV Show"}
                                    </strong>
                                    {": "}
                                    {r.title || "Untitled Review"}

                {/* NEW: Only this list scrolls independently */}
                <div className="scroll-body">
                    {visibleReviews.map((r, i) => (
                        <div className="review-card" key={r.id ?? i}>
                            <div>
                                {/* Show show/movie name and review title */}
                                <strong>
                                    {r.show || r.movie || r.showName || "Movie/TV Show"}
                                </strong>
                                {": "}
                                {r.title || "Untitled Review"}

                                {/* Star rating */}
                                <div className="stars">
                                    {"★".repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))}
                                    {"☆".repeat(
                                        5 - Math.max(0, Math.min(5, Number(r.rating) || 0))
                                    )}
                                </div>

                                {/* Date watched */}
                                {r.date && <p className="review-date">Date watched: {r.date}</p>}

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
                    ))}

                    {/* NEW: Empty state when no reviews exist */}
                    {reviews.length === 0 && (
                        <p className="review-body">You haven't posted any reviews yet.</p>
                    )}
                </div>
                <div className="scroll-curl" />

                {/* NEW: Toggle between four reviews and all reviews */}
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

                {/* Post button remains at the bottom */}
                <Link to="/show/buffy-the-vampire-slayer/reviews" className="btn post-btn">
                    + Post
                </Link>
            </section>
        </main>
    );
}
