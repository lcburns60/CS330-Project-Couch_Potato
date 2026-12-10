/**
 * account.jsx
 *
 * Account settings page. Displays the registered email and lets users change
 * their username or password, clear personal data, or delete their account.
 */

import {useState} from "react";
import {Link} from "react-router-dom";
import {useAuth} from "../context/AuthContext.jsx";
import {accountApi} from "../api/client";
import {useNavigate} from "react-router-dom";
import "./account-settings.css";

// Remove the legacy, per-user bio saved by the old profile page.
function clearLegacyProfile(userId) {
    try {
        if (userId != null) localStorage.removeItem(`profile:${userId}`);
    } catch {
        // Storage may be disabled; the server operation has already succeeded.
    }
}

// Render account settings and manage account update state.
export default function AccountPage() {
    const {user, changeUsername, deleteAccount} = useAuth();
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [passwordError, setPasswordError] = useState("");
    const [passwordSuccess, setPasswordSuccess] = useState("");
    const [busy, setBusy] = useState(false);
    const [usernameError, setUsernameError] = useState("");
    const [dangerError, setDangerError] = useState("");
    const [success, setSuccess] = useState("");
    const profilePath = `/profile/${encodeURIComponent(user?.username ?? "")}`;
    const navigate = useNavigate();

    // Validate and save a new username, reporting conflicts or other errors.
    async function saveUsername(event) {
        event.preventDefault();
        const next = username.trim();
        setUsernameError("");
        setSuccess("");
        if (!next || next === user?.username) {
            setUsernameError("Enter a different username.");
            return;
        }
        setBusy(true);
        try {
            await changeUsername(next);
            setUsername("");
            setSuccess("Username changed successfully.");
        } catch (err) {
            setUsernameError(err.status === 409 ? "That username is already taken." : err.message);
        } finally {
            setBusy(false);
        }
    }

    // Validate the new password and submit the password change.
    async function savePassword(event) {
        event.preventDefault();
        setPasswordError("");
        setPasswordSuccess("");
        if (newPassword.length < 8 || new TextEncoder().encode(newPassword).length > 72) {
            setPasswordError("Use at least 8 characters and at most 72 UTF-8 bytes.");
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordError("The new passwords do not match.");
            return;
        }
        setBusy(true);
        try {
            await accountApi.changePassword(currentPassword, newPassword);
            setPasswordSuccess("Password changed. Other sessions have been signed out.");
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
        } catch (err) {
            setPasswordError(err.message);
            setCurrentPassword("");
        } finally {
            setBusy(false);
        }
    }

    // Confirm and request personal data deletion or full account deletion.
    async function destroy(removeAccount) {
        setDangerError("");
        if (!password) {
            setDangerError("Enter your current password to continue.");
            return;
        }
        const warning = removeAccount
            ? "Permanently delete your account and all associated data? This cannot be undone."
            : "Permanently delete your reviews, favorites, watchlist, viewing history, bio and profile image? Your account will remain active. This cannot be undone.";
        if (!window.confirm(warning)) return;
        setBusy(true);
        const userId = user?.id;
        try {
            if (removeAccount) {
                await deleteAccount(password);
                clearLegacyProfile(userId);
                // Hard navigation discards in-memory media and review caches.
                window.location.replace("/");
            } else {
                await accountApi.clearData(password);
                clearLegacyProfile(userId);
                window.alert("Your personal data has been deleted.");
                window.location.replace(profilePath);
            }
        } catch (err) {
            setDangerError(err.message);
        } finally {
            setPassword("");
            setBusy(false);
        }
    }

    return (
        <main className="account-settings">
            <button type="button" onClick={() => navigate(profilePath)}>
                ← Back to Profile
            </button>
            <h1>Account Details</h1>
            <section className="account-settings-panel">
                <h2>Email</h2>
                <p className="account-email-value">{user?.email ?? "Email unavailable"}</p>
            </section>
            <section className="account-settings-panel">
                <h2>Change Username</h2>
                <p>Current username: <strong>{user?.username}</strong></p>
                <form onSubmit={saveUsername}>
                    <label htmlFor="new-username">New username</label>
                    <input id="new-username" autoComplete="off" value={username}
                        onChange={(event) => setUsername(event.target.value)} disabled={busy} required />
                    <button type="submit" disabled={busy || !username.trim()}>Change Username</button>
                </form>
                {usernameError && <p className="account-error" role="alert">{usernameError}</p>}
                {success && <p role="status">{success}</p>}
            </section>
            <section className="account-settings-panel">
                <h2>Change Password</h2>
                <form onSubmit={savePassword}>
                    <label htmlFor="current-password">Current password</label>
                    <input id="current-password" type="password" autoComplete="current-password"
                        value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required disabled={busy} />
                    <label htmlFor="new-password">New password</label>
                    <input id="new-password" type="password" autoComplete="new-password" minLength={8}
                        value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required disabled={busy} />
                    <label htmlFor="confirm-password">Confirm new password</label>
                    <input id="confirm-password" type="password" autoComplete="new-password" minLength={8}
                        value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required disabled={busy} />
                    <button type="submit" disabled={busy}>Change Password</button>
                </form>
                {passwordError && <p className="account-error" role="alert">{passwordError}</p>}
                {passwordSuccess && <p role="status">{passwordSuccess}</p>}
            </section>
            <section className="account-settings-panel">
                <h2>Two-Factor Authentication</h2>
                <p>To be implemented.</p>
            </section>
            <section className="account-settings-panel account-danger">
                <h2>Manage Your Data</h2>
                <label htmlFor="account-password">Confirm your current password</label>
                <input id="account-password" type="password" autoComplete="current-password"
                    value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
                <h3>Delete All My Data</h3>
                <p>Delete your reviews, favorites, watchlist, recently viewed history, bio and profile image. Your username, email, password and account will remain.</p>
                <button type="button" onClick={() => destroy(false)} disabled={busy}>Delete All My Data</button>
                <h3>Delete My Account</h3>
                <p>Permanently delete your entire account and its associated data. You will be signed out.</p>
                <button type="button" onClick={() => destroy(true)} disabled={busy}>Delete My Account</button>
                {dangerError && <p className="account-error" role="alert">{dangerError}</p>}
            </section>
        </main>
    );
}
