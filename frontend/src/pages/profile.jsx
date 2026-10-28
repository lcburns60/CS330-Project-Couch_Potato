// useState remembers the profile fields and whether we are editing
import {useState} from "react";
// Link navigates between pages without reloading
import {Link} from "react-router-dom";

// styles for this page only (scoped under .account-page)
import "./profile.css";

// read saved reviews (written by the review page) from localStorage
function loadReviews() {
    try {
        return JSON.parse(localStorage.getItem("reviews")) || [];
    } catch {
        return [];
    }
}

// read the saved profile, or fall back to the default text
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

// The account page. The shared header is added by the router, not here.
export default function ProfilePage() {
    const [profile, setProfile] = useState(loadProfile);
    const [editing, setEditing] = useState(false);
    const [reviews] = useState(loadReviews);

    // newest 4 reviews; empty slots stay null and show a placeholder
    const latest = reviews.slice(-4).reverse();
    const slots = Array.from({length: 4}, (_, i) => latest[i] ?? null);

    // Edit Profile button: saving writes the profile to localStorage
    function toggleEdit() {
        if (editing) localStorage.setItem("profile", JSON.stringify(profile));
        setEditing(!editing);
    }

    return (
        <main className="account-page">
            {/* ---------- left column: profile ---------- */}
            <section className="profile">
                <div className="profile-top">
                    {/* round avatar */}
                    <div className="avatar">
                        <img src="/img/bobbyhill.jpg" alt="" />
                    </div>

                    <div className="profile-info">
                        {/* username: text normally, input while editing */}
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
                            <button type="button" className="btn" onClick={toggleEdit}>
                                {editing ? "Save Profile" : "Edit Profile"}
                            </button>
                            {/* placeholder until sign-out is wired up */}
                            <button
                                type="button"
                                className="btn"
                                onClick={() => alert("Signed out")}
                            >
                                Sign Out
                            </button>
                        </div>
                    </div>
                </div>

                {/* bio box with two cut corners */}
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

                {/* help icon and Account Details at the bottom-left */}
                <div className="account-details">
                    <span className="help" aria-label="Help">
                        ?
                    </span>
                    <button type="button" className="btn">
                        Account Details
                    </button>
                </div>
            </section>

            {/* ---------- right column: scroll of reviews ---------- */}
            <section className="scroll">
                <div className="scroll-top">
                    <h2>Your Reviews</h2>
                </div>

                <div className="scroll-body">
                    {slots.map((r, i) => (
                        <div className="review-card" key={i}>
                            {r ? (
                                <div>
                                    <strong>{r.show}</strong>: {r.title}
                                    <div className="stars">
                                        {"★".repeat(r.rating)}
                                        {"☆".repeat(5 - r.rating)}
                                    </div>
                                </div>
                            ) : (
                                "Insert Review Here"
                            )}
                        </div>
                    ))}

                    {/* goes to the review page */}
                    <Link to="/show/buffy-the-vampire-slayer/reviews" className="btn post-btn">
                        + Post
                    </Link>
                </div>

                <div className="scroll-curl" />
            </section>
        </main>
    );
}
