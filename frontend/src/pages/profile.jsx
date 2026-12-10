/**
 * profile.jsx
 *
 * Personal profile page. Lets users view and edit their bio, upload or remove
 * their profile image, view or delete their reviews, and access their library
 * and account settings.
 */

import {useEffect, useState} from "react";
import {useNavigate} from "react-router-dom";

import Icon from "../components/Icon";
import {deleteReview as deleteReviewRequest, loadMyReviews} from "../utils/reviews";
import {useAuth} from "../context/AuthContext.jsx";

import {accountApi} from "../api/client";
import "./profile.css";
import "./account-settings.css";

const MAX_BIO_LENGTH = 500;
const MAX_UPLOAD_SIZE = 5 * 1024 * 1024;
const MAX_AVATAR_SIZE = 60 * 1024;
const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const DEFAULT_AVATAR = "/img/bobbyhill.jpg";

// Decode locally, scale to fit, and re-encode to JPEG before sending to the API.
async function prepareAvatar(file) {
    if (!AVATAR_TYPES.includes(file.type)) {
        throw new Error("Choose a JPEG, PNG or WebP image.");
    }
    if (file.size > MAX_UPLOAD_SIZE) {
        throw new Error("Choose an image no larger than 5 MB.");
    }
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (!image.naturalWidth || !image.naturalHeight) {
            throw new Error("This image could not be opened.");
        }
        const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image processing is unavailable.");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.85, 0.7, 0.55, 0.4]) {
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
            if (!blob || blob.type !== "image/jpeg" || blob.size > MAX_AVATAR_SIZE) continue;
            return await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(new Error("Could not read the image."));
                reader.readAsDataURL(blob);
            });
        }
        throw new Error("Could not compress the image enough. Try another image.");
    } finally {
        URL.revokeObjectURL(url);
    }
}

// Return a valid JPEG data URL or the default profile image.
function avatarSource(value) {
// Check that the value matches the format of a Base64-encoded JPEG data URL.
return typeof value === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
    return typeof value === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
        ? value : DEFAULT_AVATAR;
}

// Load and render the current user's profile and reviews.
export default function ProfilePage() {
    const {user} = useAuth();
    const navigate = useNavigate();

    const libraryPath = user
        ? `/profile/${encodeURIComponent(user.username)}/library`
        : "/login";

    const [profile, setProfile] = useState({bio: "", avatarDataUrl: null});
    const [bioDraft, setBioDraft] = useState("");
    const [editing, setEditing] = useState(false);
    const [profileLoading, setProfileLoading] = useState(true);
    const [profileReady, setProfileReady] = useState(false);
    const [profileError, setProfileError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        setProfileLoading(true);
        setProfileReady(false);
        setProfileError("");
        setProfile({bio: "", avatarDataUrl: null});
        setEditing(false);
        accountApi.getProfile(controller.signal)
            .then((data) => {
                if (controller.signal.aborted) return;
                setProfile(data);
                setProfileReady(true);
            })
            .catch((err) => {
                if (!controller.signal.aborted) setProfileError(err.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setProfileLoading(false);
            });
        return () => controller.abort();
    }, [user?.id]);

    // Reviews can now be updated and deleted
    // Reviews come from the API (newest first)
    const [reviews, setReviews] = useState([]);
    const [reviewsError, setReviewsError] = useState("");

    useEffect(() => {
        let cancelled = false;
        setReviews([]);
        setReviewsError("");
        loadMyReviews()
            .then((data) => !cancelled && setReviews(data))
            .catch((err) => !cancelled && setReviewsError(err.message));
        return () => {
            cancelled = true;
        };
    }, [user?.id]);

    // Controls whether all reviews are displayed
    const [showAllReviews, setShowAllReviews] = useState(false);

    // Show four reviews unless See All is selected
    const visibleReviews = showAllReviews ? reviews : reviews.slice(0, 4);

    // Copy the saved bio into an editable draft.
    function startEdit() {
        setBioDraft(profile.bio || "");
        setProfileError("");
        setEditing(true);
    }

    // Save the bio through the account API and exit edit mode.
    async function saveBio() {
        setBusy(true);
        setProfileError("");
        try {
            const data = await accountApi.updateBio(bioDraft);
            setProfile(data);
            setEditing(false);
        } catch (err) {
            setProfileError(err.message);
        } finally {
            setBusy(false);
        }
    }

    // Prepare and upload an image, then notify the header of the change.
    async function uploadAvatar(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        setBusy(true);
        setProfileError("");
        try {
            const imageDataUrl = await prepareAvatar(file);
            const data = await accountApi.updateAvatar(imageDataUrl);
            setProfile(data);

            window.dispatchEvent(new Event("avatar-updated"));
        } catch (err) {
            setProfileError(err.message);
        } finally {
            setBusy(false);
        }
    }

    // Remove the saved image and notify the header to refresh.
    async function removeAvatar() {
        setBusy(true);
        setProfileError("");
        try {
            await accountApi.removeAvatar();
            setProfile((current) => ({...current, avatarDataUrl: null}));
            
            window.dispatchEvent(new Event("avatar-updated"));
        } catch (err) {
            setProfileError(err.message);
        } finally {
            setBusy(false);
        }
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
                        <img src={avatarSource(profile.avatarDataUrl)} alt="Profile avatar" />
                    </div>
                    <div className="profile-info">
                        <h1>{user?.username}</h1>
                        <div className="profile-avatar-actions">
                            <label>
                                Upload Profile Image
                                <input type="file" accept="image/jpeg,image/png,image/webp"
                                    onChange={uploadAvatar} disabled={!profileReady || busy} />
                            </label>
                            {profile.avatarDataUrl && (
                                <button type="button" onClick={removeAvatar} disabled={busy}>Remove Image</button>
                            )}
                        </div>
                    </div>
                </div>
                {profileError && <p className="error" role="alert">{profileError}</p>}
                <div className="btn-row profile-bio-actions">
                    {editing ? (
                        <>
                            <button type="button" onClick={saveBio} disabled={busy}>Save Bio</button>
                            <button type="button" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
                        </>
                    ) : (
                        <button type="button" onClick={startEdit} disabled={!profileReady || busy}>Edit Bio</button>
                    )}
                </div>
                <div className="bio-box">
                    {editing ? (
                        <>
                            <textarea aria-label="Bio" value={bioDraft} maxLength={MAX_BIO_LENGTH}
                                onChange={(e) => setBioDraft(e.target.value)} disabled={busy} />

                        </>
                    ) : (
                        <div className="bio-text">{profileLoading ? "Loading profile..." : profileReady ? (profile.bio || "No bio yet.") : "Profile unavailable."}</div>
                    )}
                </div>

                {editing && <small className="profile-bio-count">{bioDraft.length}/{MAX_BIO_LENGTH}</small>}

                {/* SEARCH PERSONAL LIBRARY */}
                <button
                    type="button"
                    onClick={() => navigate(libraryPath)}
                >
                    Search Personal Library
                </button>

                {/* ACCOUNT DETAILS */}
                <div className="account-details">
                    <span className="help" aria-label="Help">
                        ?
                    </span>

                    <button type="button" onClick={() => navigate("/account")}>Account Details</button>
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
                    {visibleReviews.map((r) => {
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
