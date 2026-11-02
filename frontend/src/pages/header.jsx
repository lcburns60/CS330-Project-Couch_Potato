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
                            <Link className="nav-btn" to="/home" aria-label="Home" title="Home">
                                <svg className="icon" viewBox="0 0 24 24">
                                    <use href="#icon-home" />
                                </svg>
                            </Link>
                        </li>

                        {/* Profile */}
                        <li>
                            <Link className="nav-btn" to="/profile/bobbyhill">
                                <Icon name="person" title="Profile" />
                            <Link
                                className="nav-btn"
                                to="/profile/bobbyhill"
                                aria-label="Profile"
                                title="Profile"
                            >
                                <svg className="icon" viewBox="0 0 24 24">
                                    <use href="#icon-person" />
                                </svg>
                            </Link>
                        </li>

                        {/* Library - enlarged outlined bookmark */}
                        <li>
                            <Link
                                className="nav-btn nav-btn--circle"
                                to="/profile/bobbyhill/library"
                            >
                                <Icon name="bookmark" title="Saved" />
                                className="nav-btn"
                                to="/profile/bobbyhill/library"
                                aria-label="Library"
                                title="Library"
                            >
                                <svg className="icon library-icon" viewBox="0 0 24 24">
                                    <use href="#icon-bookmark" />
                                </svg>
                            </Link>
                        </li>

                        {/* Search */}
                        <li>
                            <Link className="nav-btn" to="/search">
                                <Icon name="search" title="Search" />
                            <Link
                                className="nav-btn"
                                to="/search"
                                aria-label="Search"
                                title="Search"
                            >
                                <svg className="icon" viewBox="0 0 24 24">
                                    <use href="#icon-search" />
                                </svg>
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
                                <svg className="icon" viewBox="0 0 24 24">
                                    <use href="#icon-star" />
                                </svg>
                            </Link>
                        </li>
                    </ul>
                </nav>
            </div>
            <div className="header-actions">
                <Link className="profile-icon" to="/account" aria-label="Account">
                    Account
                </Link>
                <button className="header-logout" type="button" onClick={logout}>
                    Sign out
                </button>
            </div>

                {/* Hidden SVG icon definitions */}
                <span hidden>
                    <svg>
                        {/* Home */}
                        <symbol id="icon-home" viewBox="0 0 24 24">
                            <path d="M12 2 1 12h3v10h6v-6h4v6h6V12h3z" />
                        </symbol>

                        {/* Profile */}
                        <symbol id="icon-person" viewBox="0 0 24 24">
                            <circle cx="12" cy="7" r="5" />
                            <path d="M2 23c0-6 4.5-9 10-9s10 3 10 9z" />
                        </symbol>

                        {/* Library - outlined bookmark */}
                        <symbol id="icon-bookmark" viewBox="0 0 24 24">
                            <path
                                d="M8 5.5h8v13l-4-3.4-4 3.4z"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinejoin="round"
                            />
                        </symbol>

                        {/* Search */}
                        <symbol id="icon-search" viewBox="0 0 24 24">
                            <circle
                                cx="10"
                                cy="10"
                                r="6.8"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.4"
                            />
                            <path
                                d="M15 15l7 7"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                                strokeLinecap="round"
                            />
                        </symbol>

                        {/* Reviews - outlined star */}
                        <symbol id="icon-star" viewBox="0 0 24 24">
                            <path
                                d="M12 2.5L14.9 8.4L21.5 9.4L16.75 14L17.85 20.6L12 17.5L6.15 20.6L7.25 14L2.5 9.4L9.1 8.4Z"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinejoin="round"
                            />
                        </symbol>

                        {/* Filter */}
                        <symbol id="icon-sliders" viewBox="0 0 24 24">
                            <g
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                            >
                                <path d="M2 5h20M2 12h20M2 19h20" />
                                <circle cx="7" cy="5" r="2.2" fill="#fff" />
                                <circle cx="17" cy="12" r="2.2" fill="#fff" />
                                <circle cx="10" cy="19" r="2.2" fill="#fff" />
                            </g>
                        </symbol>
                    </svg>
                </span>
            </div>

            {/* Account icon */}
            <Link className="profile-icon" to="/account" aria-label="Account">
                Icon
            </Link>
        </header>
    );
}
