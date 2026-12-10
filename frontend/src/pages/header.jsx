/**
 * header.jsx
 *
 * Shared navigation header for the application. Lets users access Home,
 * Profile, Library, Search, and account settings, or sign out. Displays
 * the current profile image with a default fallback.
 */

import {useEffect, useState} from "react";
import {Link} from "react-router-dom";

import Icon from "../components/Icon";
import CouchPotatoLogo from "../components/CouchPotatoLogo";
import {useAuth} from "../context/AuthContext";
import {accountApi} from "../api/client";

import "./header.css";

const DEFAULT_AVATAR = "/img/bobbyhill.jpg";

// Render navigation and keep the displayed avatar in sync with the user.
export default function PageHeader() {
    const {user, logout} = useAuth();

    const [avatar, setAvatar] = useState(DEFAULT_AVATAR);

    const profilePath = user
        ? `/profile/${encodeURIComponent(user.username)}`
        : "/login";

    // Load the user's profile image.
    useEffect(() => {
        let controller;

        setAvatar(DEFAULT_AVATAR);

        if (!user?.id) return;

        // Fetch the current profile image, cancelling any previous request.
        async function loadAvatar() {
            controller?.abort();
            controller = new AbortController();

            const {signal} = controller;

            try {
                const profile = await accountApi.getProfile(signal);

                if (signal.aborted) return;

                setAvatar(
                    profile.avatarDataUrl || DEFAULT_AVATAR
                );
            } catch (error) {
                if (!signal.aborted) {
                    setAvatar(DEFAULT_AVATAR);
                }
            }
        }

        loadAvatar();

        // Refresh when the user changes their profile picture.
        window.addEventListener("avatar-updated", loadAvatar);

        return () => {
            controller?.abort();

            window.removeEventListener(
                "avatar-updated",
                loadAvatar
            );
        };
    }, [user?.id]);

    return (
        <header className="site-header">
            <div className="site-header__left">

                {/* Website logo */}
                <Link
                    className="logo header-logo"
                    to="/home"
                    aria-label="Couch Potato Home"
                >
                    <CouchPotatoLogo className="header-logo-icon" />
                </Link>

                {/* Main navigation */}
                <nav className="main-nav" aria-label="Main">
                    <ul>
                        {/* Home */}
                        <li>
                            <Link className="nav-btn" to="/home">
                                <Icon name="home" title="Home" />
                            </Link>
                        </li>

                        {/* Profile */}
                        <li>
                            <Link className="nav-btn" to={profilePath}>
                                <Icon name="person" title="Profile" />
                            </Link>
                        </li>

                        {/* Library */}
                        <li>
                            <Link
                                className="nav-btn"
                                to={user
                                    ? `${profilePath}/library`
                                    : "/login"}
                            >
                                <Icon
                                    className="icon header-bookmark-icon"
                                    name="bookmark"
                                    title="Library"
                                />
                            </Link>
                        </li>

                        {/* Search */}
                        <li>
                            <Link className="nav-btn" to="/search">
                                <Icon name="search" title="Search" />
                            </Link>
                        </li>
                    </ul>
                </nav>
            </div>

            {/* Account controls */}
            <div className="header-actions">

                {/* Profile image / account settings */}
                <Link
                    className="profile-icon"
                    to="/account"
                    aria-label="Account settings"
                    title="Account settings"
                >
                    <img
                        className="header-avatar"
                        src={avatar}
                        alt=""
                        onError={(event) => {
                            if (
                                event.currentTarget.getAttribute("src")
                                !== DEFAULT_AVATAR
                            ) {
                                setAvatar(DEFAULT_AVATAR);
                            }
                        }}
                    />
                </Link>

                {/* Sign out */}
                <button type="button" onClick={logout}>
                    Sign out
                </button>
            </div>
        </header>
    );
}