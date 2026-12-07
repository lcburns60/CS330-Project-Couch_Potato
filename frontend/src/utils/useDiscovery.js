import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { readSession, writeSession, removeSession, sessionKey } from './discoverySession.mjs';
import { activeQuickCategory, filtersForRequest, hasFilters, normalizeFilters, quickFilters } from './discoveryState.mjs';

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

    function applyFilters(next) {
        setFilters(normalizeFilters(next));
        setStreaming(false);
    }
    function selectCategory(category) {
        if (category === 'Streaming Services') {
            setStreaming(value => !value);
            return;
        }
        // Selecting an active preset again clears filters; query is preserved.
        applyFilters(!streaming && activeQuickCategory(filters) === category ? {} : quickFilters(category));
    }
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
