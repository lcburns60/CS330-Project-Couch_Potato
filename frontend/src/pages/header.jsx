import React from "react";
import {Link} from "react-router-dom";

import Icon from "../components/Icon";
import {useAuth} from "../context/AuthContext";

export default function PageHeader() {
    const {logout} = useAuth();
    return (
        <header className="site-header">
            <div className="site-header__left">
                <span className="logo">Logo</span>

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
                            <Link className="nav-btn" to="/profile/bobbyhill">
                                <Icon name="person" title="Profile" />
                            </Link>
                        </li>

                        {/* Library - enlarged outlined bookmark */}
                        <li>
                            <Link
                                className="nav-btn nav-btn--circle"
                                to="/profile/bobbyhill/library"
                            >
                                <Icon className="icon library-icon" name="bookmark" title="Saved" />
                            </Link>
                        </li>

                        {/* Search */}
                        <li>
                            <Link className="nav-btn" to="/search">
                                <Icon name="search" title="Search" />
                            </Link>
                        </li>

                        {/* Reviews - outlined star */}
                        <li>
                            <Link
                                className="nav-btn"
                                to="/show/buffy-the-vampire-slayer/reviews"
                                aria-label="Reviews"
                                title="Reviews"
                            >
                                <Icon name="reviews" title="Search" />
                            </Link>
                        </li>
                    </ul>
                </nav>
            </div>
            <div className="header-actions">
                <Link className="profile-icon" to="/account" aria-label="Account">
                    Icon
                </Link>
                <button className="header-logout" type="button" onClick={logout}>
                    Sign out
                </button>
            </div>
        </header>
    );
}
