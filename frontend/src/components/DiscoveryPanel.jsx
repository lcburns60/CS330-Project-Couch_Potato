import {Link} from "react-router-dom";

import Icon from "./Icon";

import "./DiscoveryPanel.css";

export const categories = [
    {label: "Movies"},
    {label: "TV"},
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
                    <div className="category-tabs">
                        <button type="submit" form="discovery-search" aria-label="Search">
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
                    </div>
                </>
            ) : (
                <span />
            )}
            <div className="category-tabs" role="group" aria-label="Categories">
                <button type="button" aria-label="Filters">
                    <Icon name="sliders" />
                </button>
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
                    <span className="recent__label"> {/*Recent Searches:*/} </span>
                    <ul className="recent-list" />
                </div>
            )}
        </section>
    );
}
