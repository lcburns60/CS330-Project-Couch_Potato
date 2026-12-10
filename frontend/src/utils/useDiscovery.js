/**
 * useDiscovery.js
 *
 * Provides a React hook for managing discovery filters, search queries,
 * quick category selections, and streaming service browsing.
 *
 * Restores and persists discovery settings using route-specific session
 * storage. Maintains a consistent filter configuration between the
 * discovery panel, filter menu, and media discovery requests.
 *
 * Public hook: useDiscovery.
 */
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { readSession, writeSession, removeSession, sessionKey } from './discoverySession.mjs';
import { activeQuickCategory, filtersForRequest, hasFilters, normalizeFilters, quickFilters } from './discoveryState.mjs';

/**
 * Manages discovery state and exposes operations for modifying it.
 *
 * @returns {Object} Discovery state, control functions, active category,
 *     filtering status, and normalized request parameters.
 */
export default function useDiscovery() {
    const { pathname } = useLocation();
    const settingsKey = sessionKey(pathname, 'settings');
    const [initial] = useState(() => {
        const saved = readSession(settingsKey);
        try {
            return { filters: normalizeFilters(saved?.filters ?? {}),
                query: typeof saved?.query === 'string' ? saved.query : '',
                streaming: saved?.streaming === true };
        } catch { return { filters: {}, query: '', streaming: false }; }
    });
    const [filters, setFilters] = useState(initial.filters);
    const [query, setQuery] = useState(initial.query);
    const [streaming, setStreaming] = useState(initial.streaming);
    useEffect(() => {
        writeSession(settingsKey, { filters, query, streaming });
    }, [settingsKey, filters, query, streaming]);

    /**
 * Applies normalized filters and exits streaming service mode.
 *
 * @param {Object} next - Filter configuration to apply.
 * @returns {void}
 */
    function applyFilters(next) {
        setFilters(normalizeFilters(next));
        setStreaming(false);
    }

    /**
 * Applies or clears a category preset, or toggles streaming service mode.
 * Preserves the current search query.
 *
 * @param {string} category - Selected discovery category.
 * @returns {void}
 */
    function selectCategory(category) {
        if (category === 'Streaming Services') {
            setStreaming(value => !value);
            return;
        }
        // Selecting an active preset again clears filters; query is preserved.
        applyFilters(!streaming && activeQuickCategory(filters) === category ? {} : quickFilters(category));
    }

    /**
 * Updates the search query and exits streaming service mode.
 *
 * @param {string} text - Submitted search text.
 * @returns {void}
 */
    function search(text) {
        setQuery(text.trim());
        setStreaming(false);
    }
    function clearAll() {
        removeSession(sessionKey(pathname, 'results'));
        setFilters({});
        setQuery('');
        setStreaming(false);
    }
    return {
        filters, query, streaming, applyFilters, selectCategory, search, clearAll,
        activeCategory: streaming ? 'Streaming Services' : activeQuickCategory(filters),
        isFiltered: !!query || hasFilters(filters),
        request: filtersForRequest(filters, query)
    };
}
