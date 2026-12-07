import { useEffect, useState } from 'react';
import { getFilterOptions } from '../api/mediaFilter.js';
import { DEFAULT_TYPES, mergeOptions, validateDraft } from '../utils/discoveryState.mjs';

const OFFER_TYPES = [ ['flatrate', 'Subscription'], ['free', 'Free'], ['ads', 'With ads'], ['rent', 'Rent'], ['buy', 'Buy'] ];

function CheckOptions({ legend, options, values = [], onChange }) {
    return <fieldset><legend>{legend}</legend><div className="discovery-options">
        {options.map(({ id, label }) => <label key={id}>
            <input type="checkbox" checked={values.includes(id)} onChange={event => onChange(event.target.checked ? [...values, id] : values.filter(value => value !== id))} /> {label}
        </label>)}
    </div></fieldset>;
}

export default function FilterMenu({ filters, query, showSearch, onApply, onCancel }) {
    const [draft, setDraft] = useState(() => ({ ...filters, mediaTypes: filters.mediaTypes ?? [...DEFAULT_TYPES] }));
    const [options, setOptions] = useState(null);
    const [optionsError, setOptionsError] = useState('');
    const [retry, setRetry] = useState(0);
    const [error, setError] = useState('');
    const region = draft.region ?? 'US';
    function update(key, value) {
        setError('');
        setDraft(old => ({ ...old, [key]: value }));
    }
    useEffect(() => {
        setOptions(null);
        setOptionsError('');
        if (!/^[A-Z]{2}$/.test(region)) return;
        const controller = new AbortController();
        getFilterOptions({ region }, { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setOptions(data); })
            .catch(err => { if (!controller.signal.aborted) setOptionsError(err.message || 'Could not load filter options.'); });
        return () => controller.abort();
    }, [region, retry]);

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
            ]} values={draft.mediaTypes} onChange={value => update('mediaTypes', value)} />
            <fieldset><legend>Sort</legend><label>Sort by <select value={draft.sort ?? 'auto'} onChange={e => update('sort', e.target.value)}>
                <option value="auto">Automatic</option><option value="popularity">Popularity</option><option value="relevance">Relevance</option><option value="rating">Highest rated</option><option value="newest">Newest</option>
            </select></label></fieldset>
            <CheckOptions legend="Genres (any selected)" options={retainSelected(genres, draft.genreIds)} values={draft.genreIds} onChange={value => update('genreIds', value)} />
            <CheckOptions legend="Streaming services (any selected)" options={retainSelected(providers, draft.providerIds)} values={draft.providerIds} onChange={value => update('providerIds', value)} />
            <CheckOptions legend="Availability" options={OFFER_TYPES.map(([id, label]) => ({ id, label }))} values={draft.offerTypes} onChange={value => update('offerTypes', value)} />
            <fieldset><legend>Region</legend><label>Country code <input value={region} maxLength={2} pattern="[A-Za-z]{2}" required onChange={e => { setError(''); setDraft(old => ({ ...old, region: e.target.value.toUpperCase(), providerIds: [] })); }} /></label></fieldset>
            <fieldset><legend>Release / first air date</legend>
                <label>From <input type="date" value={draft.fromDate ?? ''} onChange={e => update('fromDate', e.target.value)} /></label>
                <label>To <input type="date" value={draft.toDate ?? ''} onChange={e => update('toDate', e.target.value)} /></label>
            </fieldset>
            <fieldset><legend>Rating</legend>
                <label>Minimum rating <input type="number" min="0" max="10" step="0.1" value={draft.minRating ?? ''} onChange={e => update('minRating', e.target.value)} /></label>
                <label>Minimum votes <input type="number" min="0" step="1" value={draft.minVotes ?? ''} onChange={e => update('minVotes', e.target.value)} /></label>
            </fieldset>
            <fieldset><legend>Original language</legend><label>Language code <input maxLength={2} pattern="[A-Za-z]{2}" placeholder="Any (e.g. en)" value={draft.originalLanguage ?? ''} onChange={e => update('originalLanguage', e.target.value.toLowerCase())} /></label></fieldset>
        </div>
        {!options && !optionsError && /^[A-Z]{2}$/.test(region) && <p role="status">Loading genres and streaming services…</p>}
        {optionsError && <p role="alert">{optionsError} <button type="button" onClick={() => setRetry(value => value + 1)}>Retry options</button></p>}
        {showSearch && draft.mediaTypes.includes('person') && <p>People appear only with a submitted text search and without title-specific filters.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="discovery-toolbar">
            <button type="button" onClick={() => { setDraft({ mediaTypes: [...DEFAULT_TYPES] }); setError(''); }}>Reset draft</button>
            <button type="button" onClick={onCancel}>Cancel</button>
            <button type="submit">Apply</button>
        </div>
    </form>;
}
