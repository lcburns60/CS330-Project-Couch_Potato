/**
 * DiscoveryPanel.jsx
 *
 * Provides a reusable interface for searching, filtering, and discovering
 * movies and television shows. Used by the Home, Search, and Library pages.
 *
 * The component manages the search input and filter menu visibility locally,
 * while delegating search operations, category selection, and filter state
 * management to the supplied discovery object.
 *
 * Library mode restricts discovery to the user's saved media and removes
 * the Streaming Services category.
 */

import { useEffect, useState } from 'react';
import Icon from './Icon';
import FilterMenu from './FilterMenu';
import { hasFilters } from '../utils/discoveryState.mjs';
import './DiscoveryPanel.css';
import './DiscoveryFilters.css';

/**
 * Available discovery categories.
 *
 * Category selections are passed to the discovery controller, which
 * determines the corresponding filters or discovery behavior.
 */
export const categories = [
    { label: 'Movies' }, { label: 'TV' }, { label: 'Streaming Services' },
    { label: 'New & Popular' }, { label: 'Comedy' }, { label: 'Horror' }
];

/**
 * Renders the search bar, category buttons, filter menu, and reset controls.
 *
 * @param {Object} props - Component configuration.
 * @param {boolean} [props.showSearch=false] - Whether to display the search bar.
 * @param {Object} props.discovery - Discovery state and control functions.
 * @param {boolean} [props.library=false] - Whether to operate in library mode.
 * @returns {JSX.Element} The discovery control panel.
 */
export default function DiscoveryPanel({ showSearch = false, discovery, library = false }) {

    // Retrieve the current discovery state and associated control functions.
    const { filters, query, streaming, activeCategory, applyFilters, selectCategory, search, clearAll } = discovery;

    // Store the unsubmitted search text separately from the active query.
    const [text, setText] = useState(query);

    // Track whether the advanced filter menu is visible.
    const [menuOpen, setMenuOpen] = useState(false);

    // Synchronize the search input when the active query changes externally.
    useEffect(() => setText(query), [query]);

    /**
     * Submits the current search text to the discovery controller.
     *
     * Prevents the browser's default form submission behavior and closes
     * the filter menu before initiating the search.
     *
     * @param {React.FormEvent<HTMLFormElement>} event - Form submission event.
     * @returns {void}
     */
    function submitSearch(event) {
        event.preventDefault();
        setMenuOpen(false);
        search(text);
    }

    return (
        <section className="search-panel" aria-label="Discovery">

            {/* Display the search bar only when enabled by the parent component. */}
            {showSearch && (
                <form className="category-tabs discovery-search-form" id="discovery-search" onSubmit={submitSearch}>
                    <button type="submit" aria-label="Search"><Icon name="search" /></button>
                    <input id="discovery-search-input" className="search-input" type="search" name="q"
                        placeholder={library ? "Search your library" : "Search titles"} aria-label="Search titles" value={text}
                        onChange={event => setText(event.target.value)} />
                </form>
            )}

            {/* Render the filter menu toggle and discovery category buttons. */}
            <div className="category-tabs" role="group" aria-label="Categories">

                {/* Highlight the filter button when filters are active outside streaming mode. */}
                <button type="button" aria-label="Filters" aria-expanded={menuOpen}
                    aria-controls={menuOpen ? 'discovery-filter-menu' : undefined}
                    className={!streaming && hasFilters(filters) ? 'discovery-selected' : undefined}
                    onClick={() => setMenuOpen(open => !open)}><Icon name="sliders" /></button>

                {/* Exclude Streaming Services from library mode and highlight the active category. */}
                {categories.filter(({ label }) => !library || label !== "Streaming Services").map(({ label }) => (
                    <button key={label} type="button" aria-pressed={activeCategory === label}
                        className={activeCategory === label ? 'discovery-selected' : undefined}
                        onClick={() => { setMenuOpen(false); selectCategory(label); }}>
                        {label}
                    </button>
                ))}
            </div>

            {/* Render the advanced filter menu when opened.
                Cancel closes the menu without applying changes.
                Apply submits the updated filters and closes the menu.
                The menu's search field is disabled in library mode. */}
            {menuOpen && <FilterMenu filters={filters} query={query} showSearch={showSearch && !library} library={library}
                onCancel={() => setMenuOpen(false)}
                onApply={next => { applyFilters(next); setMenuOpen(false); }} />}

            {/* Display the reset control when a query, filter, or streaming mode is active.
                Reset both the local search input and the discovery controller's state. */}
            {(query || hasFilters(filters) || streaming) && (
                <div className="discovery-toolbar">
                    <button type="button" onClick={() => { setMenuOpen(false); setText(''); clearAll(); }}>Clear all / Back to default</button>
                </div>
            )}
        </section>
    );
}