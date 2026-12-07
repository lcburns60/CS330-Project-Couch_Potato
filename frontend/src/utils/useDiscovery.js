import { useState } from 'react';
import { activeQuickCategory, filtersForRequest, hasFilters, normalizeFilters, quickFilters } from './discoveryState.mjs';

export default function useDiscovery() {
    const [filters, setFilters] = useState({});
    const [query, setQuery] = useState('');
    const [streaming, setStreaming] = useState(false);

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
