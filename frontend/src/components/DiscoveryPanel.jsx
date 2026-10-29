import {Link} from "react-router-dom";

import Icon from "./Icon";

export const categories = [
    {label: "Movies", to: "/movie-tv"},
    {label: "TV", to: "/movie-tv"},
    {label: "Streaming Services"},
    {label: "New & Popular"},
    {label: "Comedy"},
    {label: "Horror"}
];

export default function DiscoveryPanel({showSearch = false, activeCategory, onCategoryChange}) {
    return (
        <section className="search-panel" aria-label="Search">
            {showSearch ? (
                <>
                    <button
                        className="search-btn"
                        type="submit"
                        form="discovery-search"
                        aria-label="Search"
                    >
                        <Icon name="search" />
                    </button>
                    <input
                        id="discovery-search-input"
                        className="search-input"
                        type="search"
                        name="q"
                        placeholder="Search titles"
                        aria-label="Search titles"
                    />
                </>
            ) : (
                <span />
            )}
            <button className="filter-btn" type="button" aria-label="Filters">
                <Icon name="sliders" />
            </button>
            <div className="category-tabs" role="group" aria-label="Categories">
                {categories.map((category) =>
                    category.to ? (
                        <Link
                            key={category.label}
                            to={category.to}
                            aria-current={activeCategory === category.label ? "page" : undefined}
                        >
                            {category.label}
                        </Link>
                    ) : (
                        <button
                            key={category.label}
                            type="button"
                            aria-pressed={activeCategory === category.label}
                            onClick={() => onCategoryChange?.(category.label)}
                        >
                            {category.label}
                        </button>
                    )
                )}
            </div>
            {showSearch && (
                <div className="recent">
                    <span className="recent__label">Recent Searches:</span>
                    <ul className="recent-list" />
                </div>
            )}
        </section>
    );
}
