import { useEffect, useState } from 'react';
import Icon from './Icon';
import FilterMenu from './FilterMenu';
import { hasFilters } from '../utils/discoveryState.mjs';
import './DiscoveryPanel.css';
import './DiscoveryFilters.css';

export const categories = [
    { label: 'Movies' }, { label: 'TV' }, { label: 'Streaming Services' },
    { label: 'New & Popular' }, { label: 'Comedy' }, { label: 'Horror' }
];

export default function DiscoveryPanel({ showSearch = false, discovery, library = false }) {
    const { filters, query, streaming, activeCategory, applyFilters, selectCategory, search, clearAll } = discovery;
    const [text, setText] = useState(query);
    const [menuOpen, setMenuOpen] = useState(false);
    useEffect(() => setText(query), [query]);

    function submitSearch(event) {
        event.preventDefault();
        setMenuOpen(false);
        search(text);
    }

    return (
        <section className="search-panel" aria-label="Discovery">
            {showSearch && (
                <form className="category-tabs discovery-search-form" id="discovery-search" onSubmit={submitSearch}>
                    <button type="submit" aria-label="Search"><Icon name="search" /></button>
                    <input id="discovery-search-input" className="search-input" type="search" name="q"
                        placeholder={library ? "Search your library" : "Search titles"} aria-label="Search titles" value={text}
                        onChange={event => setText(event.target.value)} />
                </form>
            )}
            <div className="category-tabs" role="group" aria-label="Categories">
                <button type="button" aria-label="Filters" aria-expanded={menuOpen}
                    aria-controls={menuOpen ? 'discovery-filter-menu' : undefined}
                    className={!streaming && hasFilters(filters) ? 'discovery-selected' : undefined}
                    onClick={() => setMenuOpen(open => !open)}><Icon name="sliders" /></button>
                {categories.filter(({ label }) => !library || label !== "Streaming Services").map(({ label }) => (
                    <button key={label} type="button" aria-pressed={activeCategory === label}
                        className={activeCategory === label ? 'discovery-selected' : undefined}
                        onClick={() => { setMenuOpen(false); selectCategory(label); }}>
                        {label}
                    </button>
                ))}
            </div>
            {menuOpen && <FilterMenu filters={filters} query={query} showSearch={showSearch && !library} library={library}
                onCancel={() => setMenuOpen(false)}
                onApply={next => { applyFilters(next); setMenuOpen(false); }} />}
            {(query || hasFilters(filters) || streaming) && (
                <div className="discovery-toolbar">
                    <button type="button" onClick={() => { setMenuOpen(false); setText(''); clearAll(); }}>Clear all / Back to default</button>
                </div>
            )}
        </section>
    );
}
