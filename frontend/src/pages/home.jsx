import React from "react";
import {Link} from "react-router-dom";

import MediaCards from "./mediacards";

import "./home.css";

export default function HomePage() {
    return (
        <main>
            <link rel="preconnect" href="https://fonts.gstatic.com" />
            <link
                href="https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,400;0,500;1,400&display=swap"
                rel="stylesheet"
            />
            <section class="search-panel" aria-label="Search">
                <button class="filter-btn" type="button" aria-label="Filters">
                    <svg class="icon" aria-hidden="true">
                        <use href="#icon-sliders" />
                    </svg>
                </button>
                <div className="category-tabs" role="group" aria-label="Categories">
                    <Link to="/movie-tv">Movies</Link>
                    <Link to="/movie-tv">TV</Link>
                    <button type="button" aria-pressed="false">
                        Streaming Services
                    </button>
                    <button type="button" aria-pressed="false">
                        New &amp; Popular
                    </button>
                    <button type="button" aria-pressed="false">
                        Comedy
                    </button>
                    <button type="button" aria-pressed="false">
                        Horror
                    </button>
                </div>
            </section>
            <div class="content">
                <MediaCards sectionTitle={"Recommended"} />
                <MediaCards sectionTitle={"Trending"} />
                <MediaCards sectionTitle={"New Releases"} />
            </div>
        </main>
    );
}
