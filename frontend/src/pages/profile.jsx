import {useState} from "react";
import {Link} from "react-router-dom";

import ReviewCard from "../components/ReviewCard";
import {loadReviews} from "../utils/reviews";

import "./profile.css";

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
                                onChange={(e) => setProfile({...profile, username: e.target.value})}
                            />
                        ) : (
                            <h1>{profile.username}</h1>
                        )}
                        <div className="btn-row">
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
                <div className="bio-box">
                    {editing ? (
                        <textarea
                            value={profile.bio}
                            onChange={(e) => setProfile({...profile, bio: e.target.value})}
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
                    <Link to="/show/buffy-the-vampire-slayer/reviews" className="btn post-btn">
                        + Post
                    </Link>
                </div>
                <div className="scroll-curl" />
            </section>
        </main>
    );
}
