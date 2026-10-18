import React from 'react';

import {Routes, Route, Link, BrowserRouter} from "react-router-dom";

export default function PageHeader() {
    return (
        <header class="site-header">
            <div class="site-header__left">
                <Link class="logo" to="/" aria-label="Home">Logo</Link>
                <nav class="main-nav" aria-label="Main">
                    <nav>
                        <Link to="/show/buffy-the-vampire-slayer/reviews">Reviews</Link>{" | "}
                    </nav>
                    <ul>
                        <li>
                            <Link class="nav-btn" to="/" aria-label="Home">
                                <svg class="icon" aria-hidden="true"><use href="#icon-home"/></svg>
                            </Link>
                        </li>
                        <li>
                            <Link class="nav-btn" to="/profile/bobbyhill" aria-label="Profile">
                                <svg class="icon" aria-hidden="true"><use href="#icon-person"/></svg>
                            </Link>
                        </li>
                        <li>
                            <Link class="nav-btn nav-btn--circle" to="#" aria-label="Saved">
                                <svg class="icon" aria-hidden="true"><use href="#icon-bookmark"/></svg>
                            </Link>
                        </li>
                        <li>
                            <Link class="nav-btn" to="/search" aria-label="Search" aria-current="page">
                                <svg class="icon" aria-hidden="true"><use href="#icon-search"/></svg>
                            </Link>
                        </li>
                    </ul>
                </nav>
                <svg width="0" height="0" aria-hidden="true" focusable="false">
                    <symbol id="icon-home" viewBox="0 0 24 24">
                        <path d="M12 2 1 12h3v10h6v-6h4v6h6V12h3z"/>
                    </symbol>
                    <symbol id="icon-person" viewBox="0 0 24 24">
                        <circle cx="12" cy="7" r="5"/>
                        <path d="M2 23c0-6 4.5-9 10-9s10 3 10 9z"/>
                    </symbol>
                    <symbol id="icon-bookmark" viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="12"/>
                        <path d="M8 5.5h8v13l-4-3.4-4 3.4z" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>
                    </symbol>
                    <symbol id="icon-search" viewBox="0 0 24 24">
                        <circle cx="10" cy="10" r="6.8" fill="none" stroke="currentColor" stroke-width="2.4"/>
                        <path d="M15 15l7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
                    </symbol>
                    <symbol id="icon-sliders" viewBox="0 0 24 24">
                        <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                            <path d="M2 5h20M2 12h20M2 19h20"/>
                            <circle cx="7" cy="5" r="2.2" fill="#fff"/>
                            <circle cx="17" cy="12" r="2.2" fill="#fff"/>
                            <circle cx="10" cy="19" r="2.2" fill="#fff"/>
                        </g>
                    </symbol>
                </svg>
            </div>
            <Link class="profile-icon" to="/account" aria-label="Account">Icon</Link>
        </header>
    );
}
