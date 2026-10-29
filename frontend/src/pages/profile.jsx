import {useState} from "react";
import {Link} from "react-router-dom";

import ReviewCard from "../components/ReviewCard";
import {loadReviews} from "../utils/reviews";

import "./profile.css";

import "./profile.css";

// Read saved reviews from localStorage
function loadReviews() {
    try {
        return JSON.parse(localStorage.getItem("reviews")) || [];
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

    // Show the latest 4 reviews
    const latest = reviews.slice(-4).reverse();
    const slots = Array.from({length: 4}, (_, i) => latest[i] ?? null);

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

                                    {/* Show star rating */}
                                    <div className="stars">
                                        {"★".repeat(
                                            Math.max(0, Math.min(5, Number(r.rating) || 0))
                                        )}
                                        {"☆".repeat(
                                            5 - Math.max(0, Math.min(5, Number(r.rating) || 0))
                                        )}
                                    </div>

                                    {/* NEW: Show the review body */}
                                    <p className="review-body">
                                        {r.text ||
                                            r.body ||
                                            r.reviewText ||
                                            "No review text available."}
                                    </p>
                                </div>
                            ) : (
                                "Insert Review Here"
                            )}
                        </div>
                    ))}

                    {/* Link to the review page */}
                    <Link to="/show/buffy-the-vampire-slayer/reviews" className="btn post-btn">
                        + Post
                    </Link>
                </div>
                <div className="scroll-curl" />
            </section>
        </main>
    );
}
