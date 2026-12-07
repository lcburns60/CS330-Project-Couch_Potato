import { useEffect, useState } from 'react';
import { getFilterOptions, getMenuMetadata, searchKeywords } from '../api/mediaFilter.js';
import { DEFAULT_TYPES, mergeOptions, validateDraft } from '../utils/discoveryState.mjs';

const OFFER_TYPES = [ ['flatrate', 'Subscription'], ['free', 'Free'], ['ads', 'With ads'], ['rent', 'Rent'], ['buy', 'Buy'] ];

function CheckOptions({ legend, options, values = [], onChange }) {
    return <fieldset><legend>{legend}</legend><div className="discovery-options">
        {options.map(({ id, label }) => <label key={id}>
            <input type="checkbox" checked={values.includes(id)} onChange={event => onChange(event.target.checked ? [...values, id] : values.filter(value => value !== id))} /> {label}
        </label>)}
    </div></fieldset>;
}

// Keyword names remain in draft/session state; only IDs go to TMDB discovery.
function KeywordPicker({ values = [], onChange }) {
    const [text, setText] = useState('');
    const [request, setRequest] = useState(null);
    const [results, setResults] = useState([]);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        if (!request) return;
        const controller = new AbortController();
        setLoading(true);
        setError('');
        searchKeywords(request.query, request.page, { signal: controller.signal })
            .then(data => {
                if (controller.signal.aborted) return;
                setResults(old => [...new Map([...(request.page === 1 ? [] : old), ...(data.results ?? [])].map(k => [k.id, k])).values()]);
                setHasMore(request.page < Math.min(500, data.total_pages ?? 0));
            })
            .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Could not search keywords.'); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [request]);
    function lookup() {
        if (!text.trim()) return;
        setResults([]);
        setHasMore(false);
        setLoading(true);
        setRequest({ query: text.trim(), page: 1 });
    }
    return <fieldset><legend>Keywords (any selected)</legend>
        <label>Find a keyword <input type="search" value={text} placeholder="e.g. time travel" onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); lookup(); } }} /></label>
        <button type="button" disabled={!text.trim()} onClick={lookup}>Find keywords</button>
        {values.length > 0 && <div aria-label="Selected keywords">{values.map(k => <div key={k.id}>
            {k.name} <button type="button" aria-label={`Remove ${k.name}`} onClick={() => onChange(values.filter(v => v.id !== k.id))}>Remove</button>
        </div>)}</div>}
        <div className="discovery-options">{results.map(k => <label key={k.id}>
            <input type="checkbox" checked={values.some(v => v.id === k.id)} onChange={e => onChange(e.target.checked ? [...values, { id: k.id, name: k.name }] : values.filter(v => v.id !== k.id))} /> {k.name}
        </label>)}</div>
        {loading && <p role="status">Searching keywords…</p>}
        {error && <p role="alert">{error} <button type="button" onClick={() => setRequest(old => ({ ...old }))}>Retry</button></p>}
        {!loading && !error && request && !results.length && <p>No keywords found.</p>}
        {hasMore && !error && <button type="button" disabled={loading} onClick={() => setRequest(old => ({ ...old, page: old.page + 1 }))}>More keywords</button>}
    </fieldset>;
}

export default function FilterMenu({ filters, query, showSearch, onApply, onCancel, library = false }) {
    const [draft, setDraft] = useState(() => ({ ...filters, mediaTypes: filters.mediaTypes ?? [...DEFAULT_TYPES] }));
    const [options, setOptions] = useState(null);
    const [optionsError, setOptionsError] = useState('');
    const [retry, setRetry] = useState(0);
    const [error, setError] = useState('');
    const [metadata, setMetadata] = useState(null);
    const [metadataError, setMetadataError] = useState('');
    const [metadataRetry, setMetadataRetry] = useState(0);
    const [keywordReset, setKeywordReset] = useState(0);
    function update(key, value) {
        setError('');
        setDraft(old => ({ ...old, [key]: value }));
    }
    useEffect(() => {
        setOptions(null);
        setOptionsError('');
        const controller = new AbortController();
        getFilterOptions({}, { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setOptions(data); })
            .catch(err => { if (!controller.signal.aborted) setOptionsError(err.message || 'Could not load filter options.'); });
        return () => controller.abort();
    }, [retry]);
    useEffect(() => {
        const controller = new AbortController();
        setMetadataError('');
        getMenuMetadata({ signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setMetadata(data); })
            .catch(err => { if (!controller.signal.aborted) setMetadataError(err.message || 'Could not load language and certification choices.'); });
        return () => controller.abort();
    }, [metadataRetry]);

    const genres = mergeOptions(options, 'genres', 'id', 'name').map(option => ({
        ...option, label: option.label + (option.types.length === 1 ? ` (${option.types[0] === 'movie' ? 'movies' : 'TV'})` : '')
    }));
    const providers = mergeOptions(options, 'providers', 'provider_id', 'provider_name');
    const retainSelected = (list, selected = []) => [...list, ...selected.filter(id => !list.some(option => option.id === id)).map(id => ({ id, label: `Selected ID ${id}` }))];
    function submit(event) {
        event.preventDefault();
        const message = validateDraft(draft, query);
        if (message) { setError(message); return; }
        onApply(draft);
    }
    return <form id="discovery-filter-menu" className="discovery-filter-menu" onSubmit={submit}>
        <h2>Filters</h2>
        <div className="discovery-filter-grid">
            <CheckOptions legend="Media types" options={[
                { id: 'movie', label: 'Movies' }, { id: 'tv', label: 'TV shows' },
                ...(showSearch ? [{ id: 'person', label: 'People (text searches only)' }] : [])
            ]} values={draft.mediaTypes} onChange={value => {
                setError('');
                setDraft(old => ({ ...old, mediaTypes: value, certification: value.length === 1 && value[0] === old.certification?.split(':')[0] ? old.certification : '' }));
            }} />
            <fieldset><legend>Sort</legend><label>Sort by <select value={draft.sort ?? 'auto'} onChange={e => update('sort', e.target.value)}>
                <option value="auto">{library ? "Automatic (recently saved)" : "Automatic (relevance or popularity)"}</option><option value="popularity">Popularity</option><option value="relevance">{library ? "Recently saved" : "Relevance"}</option><option value="rating">Highest rated</option><option value="newest">Newest</option>
            </select></label></fieldset>
            <CheckOptions legend="Genres (any selected)" options={retainSelected(genres, draft.genreIds)} values={draft.genreIds} onChange={value => update('genreIds', value)} />
            <CheckOptions legend="Streaming services (any selected)" options={retainSelected(providers, draft.providerIds)} values={draft.providerIds} onChange={value => update('providerIds', value)} />
            <CheckOptions legend="Availability" options={OFFER_TYPES.map(([id, label]) => ({ id, label }))} values={draft.offerTypes} onChange={value => update('offerTypes', value)} />
            <fieldset><legend>Release / first air date</legend>
                <label>From <input type="date" value={draft.fromDate ?? ''} onChange={e => update('fromDate', e.target.value)} /></label>
                <label>To <input type="date" value={draft.toDate ?? ''} onChange={e => update('toDate', e.target.value)} /></label>
            </fieldset>
            <fieldset><legend>Rating</legend>
                <label>Minimum rating <input type="number" min="0" max="10" step="0.1" value={draft.minRating ?? ''} onChange={e => update('minRating', e.target.value)} /></label>
                <label>Maximum rating <input type="number" min="0" max="10" step="0.1" value={draft.maxRating ?? ''} onChange={e => update('maxRating', e.target.value)} /></label>
                <label>Minimum votes <input type="number" min="0" step="1" value={draft.minVotes ?? ''} onChange={e => update('minVotes', e.target.value)} /></label>
            </fieldset>
            <fieldset><legend>Original language</legend><label>Language <select value={draft.originalLanguage ?? ''} onChange={e => update('originalLanguage', e.target.value)}>
                <option value="">Any language</option>
                {draft.originalLanguage && !metadata?.languages.some(l => l.id === draft.originalLanguage) && <option value={draft.originalLanguage}>{new Intl.DisplayNames(['en'], { type: 'language' }).of(draft.originalLanguage)} (previous selection)</option>}
                {metadata?.languages.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select></label></fieldset>
            <fieldset><legend>Age certification (US)</legend><label>Certification <select value={draft.certification ?? ''} onChange={e => {
                const certification = e.target.value;
                setError('');
                setDraft(old => ({ ...old, certification, ...(certification ? { mediaTypes: [certification.split(':')[0]] } : {}) }));
            }}>
                <option value="">Any certification</option>
                {draft.certification && !['movie', 'tv'].some(t => metadata?.certifications[t].some(c => `${t}:${c.certification}` === draft.certification)) && <option value={draft.certification}>{draft.certification} (previous selection)</option>}
                {['movie', 'tv'].map(type => <optgroup key={type} label={type === 'movie' ? 'Movies' : 'TV shows'}>
                    {[...(metadata?.certifications[type] ?? [])].sort((a, b) => a.order - b.order).filter(c => /^[A-Z0-9-]+$/.test(c.certification)).map(c => <option key={c.certification} value={`${type}:${c.certification}`} title={c.meaning}>{c.certification}</option>)}
                </optgroup>)}
            </select></label><small>Exact US rating. Choosing one selects its media type; changing media types clears the certification.</small></fieldset>
            <fieldset><legend>Runtime (minutes)</legend>
                <label>Minimum <input type="number" min="1" step="1" value={draft.minRuntime ?? ''} onChange={e => update('minRuntime', e.target.value)} /></label>
                <label>Maximum <input type="number" min="1" step="1" value={draft.maxRuntime ?? ''} onChange={e => update('maxRuntime', e.target.value)} /></label>
                <small>Movie duration or reported TV episode duration.</small>
            </fieldset>
            <KeywordPicker key={keywordReset} values={draft.keywords} onChange={value => update('keywords', value)} />
        </div>
        {!options && !optionsError && <p role="status">Loading genres and streaming services…</p>}
        {optionsError && <p role="alert">{optionsError} <button type="button" onClick={() => setRetry(value => value + 1)}>Retry options</button></p>}
        {!metadata && !metadataError && <p role="status">Loading languages and certifications…</p>}
        {metadataError && <p role="alert">{metadataError} <button type="button" onClick={() => setMetadataRetry(n => n + 1)}>Retry languages and certifications</button></p>}
        {showSearch && draft.mediaTypes.includes('person') && <p>People appear only with a submitted text search and without title-specific filters.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="discovery-toolbar">
            <button type="button" onClick={() => { setDraft({ mediaTypes: [...DEFAULT_TYPES] }); setKeywordReset(n => n + 1); setError(''); }}>Reset draft</button>
            <button type="button" onClick={onCancel}>Cancel</button>
            <button type="submit">Apply</button>
        </div>
    </form>;
}
