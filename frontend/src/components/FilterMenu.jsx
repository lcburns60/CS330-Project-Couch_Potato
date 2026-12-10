/**
 * FilterMenu.jsx
 *
 * Provides the advanced discovery filter form used by the Home, Search,
 * and Library pages through DiscoveryPanel. Maintains a local draft of the
 * active filters so users can edit, reset, or cancel changes before applying
 * them to the discovery controller.
 *
 * Retrieves genre, watch provider, language, certification, and keyword
 * options through the media filtering API. Supports loading, retry, and
 * request cancellation for asynchronous option requests.
 *
 * Validates draft filters against the current search query before passing
 * them to the parent through onApply. Does not execute title discovery itself.
 *
 * Public component: FilterMenu.
 * Internal components: CheckOptions and KeywordPicker.
 */

import { useEffect, useState } from 'react';
import {
    getFilterOptions,
    getMenuMetadata,
    searchKeywords
} from '../api/mediaFilter.js';
import {
    DEFAULT_TYPES,
    mergeOptions,
    validateDraft
} from '../utils/discoveryState.mjs';

const OFFER_TYPES = [
    ['flatrate', 'Subscription'],
    ['free', 'Free'],
    ['ads', 'With ads'],
    ['rent', 'Rent'],
    ['buy', 'Buy']
];


/**
 * Renders a controlled checkbox group for selecting multiple options.
 *
 * @param {Object} props - Checkbox group configuration.
 * @param {string} props.legend - Heading displayed for the group.
 * @param {Array<{id: (string|number), label: string}>} props.options - Available choices.
 * @param {Array<string|number>} [props.values=[]] - Currently selected option IDs.
 * @param {function(Array<string|number>): void} props.onChange - Receives the updated selection.
 * @param {string} [props.className=''] - Optional fieldset CSS class.
 * @returns {React.JSX.Element} Checkbox group reflecting the current selection.
 */
function CheckOptions({
    legend,
    options,
    values = [],
    onChange,
    className = ''
}) {
    return (
        <fieldset className={className}>
            <legend>{legend}</legend>

            <div className="discovery-options">
                {options.map(({ id, label }) => (
                    <label key={id}>
                        <input
                            type="checkbox"
                            checked={values.includes(id)}
                            onChange={event =>
                                onChange(
                                    event.target.checked
                                        ? [...values, id]
                                        : values.filter(value => value !== id)
                                )
                            }
                        />
                        <span>{label}</span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
}


/**
 * Renders a searchable, paginated keyword selector with removal controls.
 * Keyword names remain in draft/session state; only IDs go to TMDB discovery.
 *
 * @param {Object} props - Keyword picker configuration.
 * @param {Array<{id: number, name: string}>} [props.values=[]] - Selected keywords.
 * @param {function(Array<{id: number, name: string}>): void} props.onChange -
 *     Receives the updated array of selected keyword records.
 * @returns {React.JSX.Element} Keyword search and selection controls.
 */
function KeywordPicker({ values = [], onChange }) {
    const [text, setText] = useState('');
    const [request, setRequest] = useState(null);
    const [results, setResults] = useState([]);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Load keyword search results and cancel outdated requests.
    useEffect(() => {
        if (!request) return;

        const controller = new AbortController();

        setLoading(true);
        setError('');

        searchKeywords(request.query, request.page, {
            signal: controller.signal
        })
            .then(data => {
                if (controller.signal.aborted) return;

                setResults(old => [
                    ...new Map(
                        [
                            ...(request.page === 1 ? [] : old),
                            ...(data.results ?? [])
                        ].map(k => [k.id, k])
                    ).values()
                ]);

                setHasMore(
                    request.page < Math.min(500, data.total_pages ?? 0)
                );
            })
            .catch(err => {
                if (!controller.signal.aborted) {
                    setError(
                        err.message || 'Could not search keywords.'
                    );
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [request]);

    /**
     * Begins a new search using the current trimmed keyword input.
     * Clears previous results and requests the first page if the input is nonempty.
     *
     * @returns {void}
     */
    function lookup() {
        if (!text.trim()) return;

        setResults([]);
        setHasMore(false);
        setLoading(true);

        setRequest({
            query: text.trim(),
            page: 1
        });
    }

    return (
        <fieldset>
            <legend>Keywords (any selected)</legend>

            <label>
                Find a keyword
                <input
                    type="search"
                    value={text}
                    placeholder="e.g. time travel"
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            lookup();
                        }
                    }}
                />
            </label>

            <button
                type="button"
                disabled={!text.trim()}
                onClick={lookup}
            >
                Find keywords
            </button>

            {/* Currently selected keywords. */}
            {values.length > 0 && (
                <div aria-label="Selected keywords">
                    {values.map(k => (
                        <div key={k.id}>
                            {k.name}{' '}
                            <button
                                type="button"
                                aria-label={`Remove ${k.name}`}
                                onClick={() =>
                                    onChange(
                                        values.filter(v => v.id !== k.id)
                                    )
                                }
                            >
                                Remove
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {/* Keyword search results. */}
            <div className="discovery-options">
                {results.map(k => (
                    <label key={k.id}>
                        <input
                            type="checkbox"
                            checked={values.some(v => v.id === k.id)}
                            onChange={e =>
                                onChange(
                                    e.target.checked
                                        ? [
                                            ...values,
                                            { id: k.id, name: k.name }
                                        ]
                                        : values.filter(v => v.id !== k.id)
                                )
                            }
                        />
                        <span>{k.name}</span>
                    </label>
                ))}
            </div>

            {/* Keyword search status and errors. */}
            {loading && (
                <p role="status">Searching keywords…</p>
            )}

            {error && (
                <p role="alert">
                    {error}{' '}
                    <button
                        type="button"
                        onClick={() => setRequest(old => ({ ...old }))}
                    >
                        Retry
                    </button>
                </p>
            )}

            {!loading && !error && request && !results.length && (
                <p>No keywords found.</p>
            )}

            {hasMore && !error && (
                <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                        setRequest(old => ({
                            ...old,
                            page: old.page + 1
                        }))
                    }
                >
                    More keywords
                </button>
            )}
        </fieldset>
    );
}


/**
 * Renders the advanced filter form and manages its unsubmitted draft state.
 *
 * @param {Object} props - Filter menu configuration.
 * @param {Object} props.filters - Applied filters used to initialize the draft.
 * @param {string} props.query - Current submitted search query, used for validation.
 * @param {boolean} props.showSearch - Enables the person option and search-related guidance.
 * @param {function(Object): void} props.onApply - Receives the validated draft filters.
 * @param {function(): void} props.onCancel - Called when the user cancels the menu.
 * @param {boolean} [props.library=false] - Uses library-specific sort labels and guidance.
 * @returns {React.JSX.Element} Filter form with option controls and action buttons.
 */
export default function FilterMenu({
    filters,
    query,
    showSearch,
    onApply,
    onCancel,
    library = false
}) {
    // Draft filters.
    const [draft, setDraft] = useState(() => ({
        ...filters,
        mediaTypes: filters.mediaTypes ?? [...DEFAULT_TYPES]
    }));

    // Genre and streaming service request state.
    const [options, setOptions] = useState(null);
    const [optionsError, setOptionsError] = useState('');
    const [retry, setRetry] = useState(0);

    // Filter validation state.
    const [error, setError] = useState('');

    // Language and certification request state.
    const [metadata, setMetadata] = useState(null);
    const [metadataError, setMetadataError] = useState('');
    const [metadataRetry, setMetadataRetry] = useState(0);

    // Used to reset the keyword picker.
    const [keywordReset, setKeywordReset] = useState(0);


    /**
     * Updates one draft filter and clears the current validation error.
     *
     * @param {string} key - Name of the draft filter property to update.
     * @param {*} value - Replacement value for the specified property.
     * @returns {void}
     */
    function update(key, value) {
        setError('');

        setDraft(old => ({
            ...old,
            [key]: value
        }));
    }


    // Load genre and streaming service choices.
    useEffect(() => {
        setOptions(null);
        setOptionsError('');

        const controller = new AbortController();

        getFilterOptions({}, {
            signal: controller.signal
        })
            .then(data => {
                if (!controller.signal.aborted) {
                    setOptions(data);
                }
            })
            .catch(err => {
                if (!controller.signal.aborted) {
                    setOptionsError(
                        err.message || 'Could not load filter options.'
                    );
                }
            });

        return () => controller.abort();
    }, [retry]);


    // Load language and age certification choices.
    useEffect(() => {
        const controller = new AbortController();

        setMetadataError('');

        getMenuMetadata({
            signal: controller.signal
        })
            .then(data => {
                if (!controller.signal.aborted) {
                    setMetadata(data);
                }
            })
            .catch(err => {
                if (!controller.signal.aborted) {
                    setMetadataError(
                        err.message ||
                        'Could not load language and certification choices.'
                    );
                }
            });

        return () => controller.abort();
    }, [metadataRetry]);


    // Prepare genre options and identify media-specific genres.
    const genres = mergeOptions(
        options,
        'genres',
        'id',
        'name'
    ).map(option => ({
        ...option,
        label: option.label + (
            option.types.length === 1
                ? ` (${option.types[0] === 'movie' ? 'movies' : 'TV'})`
                : ''
        )
    }));


    // Prepare streaming service options.
    const providers = mergeOptions(
        options,
        'providers',
        'provider_id',
        'provider_name'
    );


    /**
     * Retains previously selected IDs even if they are not present in the
     * currently available options by adding placeholder entries.
     *
     * @param {Array<{id: (string|number), label: string}>} list - Available options.
     * @param {Array<string|number>} [selected=[]] - Previously selected IDs.
     * @returns {Array<{id: (string|number), label: string}>} A new array containing
     *     the original options and placeholders for missing selections.
     */
    const retainSelected = (list, selected = []) => [
        ...list,
        ...selected
            .filter(id => !list.some(option => option.id === id))
            .map(id => ({
                id,
                label: `Selected ID ${id}`
            }))
    ];


    /**
     * Validates the draft against the current query and applies it if valid.
     * Prevents native form submission and displays any validation error.
     *
     * @param {React.FormEvent<HTMLFormElement>} event - Form submission event.
     * @returns {void}
     */
    function submit(event) {
        event.preventDefault();

        const message = validateDraft(draft, query);

        if (message) {
            setError(message);
            return;
        }

        onApply(draft);
    }


    // Render the filter menu.
    return (
        <form
            id="discovery-filter-menu"
            className="discovery-filter-menu"
            onSubmit={submit}
        >
            <h2>Filters</h2>

            <div className="discovery-filter-grid">

                {/* Media Types */}
                <CheckOptions
                    legend="Media types"
                    options={[
                        { id: 'movie', label: 'Movies' },
                        { id: 'tv', label: 'TV shows' },
                        ...(showSearch
                            ? [{
                                id: 'person',
                                label: 'People (text searches only)'
                            }]
                            : [])
                    ]}
                    values={draft.mediaTypes}
                    onChange={value => {
                        setError('');

                        setDraft(old => ({
                            ...old,
                            mediaTypes: value,
                            certification:
                                value.length === 1 &&
                                value[0] === old.certification?.split(':')[0]
                                    ? old.certification
                                    : ''
                        }));
                    }}
                />


                {/* Sort */}
                <fieldset>
                    <legend>Sort</legend>

                    <label>
                        Sort by
                        <select
                            value={draft.sort ?? 'auto'}
                            onChange={e =>
                                update('sort', e.target.value)
                            }
                        >
                            <option value="auto">
                                Automatic
                            </option>

                            <option value="popularity">
                                Popularity
                            </option>

                            <option value="relevance">
                                {library ? "Recently saved" : "Relevance"}
                            </option>

                            <option value="rating">
                                Highest rated
                            </option>

                            <option value="newest">
                                Newest
                            </option>
                        </select>
                    </label>

                    {(draft.sort ?? 'auto') === 'auto' && (
                        <small>
                            {library
                                ? "Automatically sorts by recently saved."
                                : "Automatically sorts by relevance or popularity."}
                        </small>
                    )}
                </fieldset>


                {/* Genres */}
                <CheckOptions
                    legend="Genres (any selected)"
                    options={retainSelected(genres, draft.genreIds)}
                    values={draft.genreIds}
                    onChange={value => update('genreIds', value)}
                />


                {/* Streaming Services */}
                <CheckOptions
                    className="streaming-services-options"
                    legend="Streaming services (any selected)"
                    options={retainSelected(providers, draft.providerIds)}
                    values={draft.providerIds}
                    onChange={value => update('providerIds', value)}
                />


                {/* Availability */}
                <CheckOptions
                    legend="Availability"
                    options={OFFER_TYPES.map(([id, label]) => ({
                        id,
                        label
                    }))}
                    values={draft.offerTypes}
                    onChange={value => update('offerTypes', value)}
                />


                {/* Release / First Air Date */}
                <fieldset>
                    <legend>Release / first air date</legend>

                    <label>
                        From
                        <input
                            type="date"
                            value={draft.fromDate ?? ''}
                            onChange={e =>
                                update('fromDate', e.target.value)
                            }
                        />
                    </label>

                    <label>
                        To
                        <input
                            type="date"
                            value={draft.toDate ?? ''}
                            onChange={e =>
                                update('toDate', e.target.value)
                            }
                        />
                    </label>
                </fieldset>


                {/* Rating */}
                <fieldset>
                    <legend>Rating</legend>

                    <label>
                        Minimum rating
                        <input
                            type="number"
                            min="0"
                            max="10"
                            step="0.1"
                            value={draft.minRating ?? ''}
                            onChange={e =>
                                update('minRating', e.target.value)
                            }
                        />
                    </label>

                    <label>
                        Maximum rating
                        <input
                            type="number"
                            min="0"
                            max="10"
                            step="0.1"
                            value={draft.maxRating ?? ''}
                            onChange={e =>
                                update('maxRating', e.target.value)
                            }
                        />
                    </label>

                    <label>
                        Minimum votes
                        <input
                            type="number"
                            min="0"
                            step="1"
                            value={draft.minVotes ?? ''}
                            onChange={e =>
                                update('minVotes', e.target.value)
                            }
                        />
                    </label>
                </fieldset>


                {/* Original Language */}
                <fieldset>
                    <legend>Original language</legend>

                    <label>
                        Language
                        <select
                            value={draft.originalLanguage ?? ''}
                            onChange={e =>
                                update('originalLanguage', e.target.value)
                            }
                        >
                            <option value="">
                                Any language
                            </option>

                            {draft.originalLanguage &&
                                !metadata?.languages.some(
                                    l => l.id === draft.originalLanguage
                                ) && (
                                    <option value={draft.originalLanguage}>
                                        {new Intl.DisplayNames(
                                            ['en'],
                                            { type: 'language' }
                                        ).of(draft.originalLanguage)}
                                        {' '}(previous selection)
                                    </option>
                                )}

                            {metadata?.languages.map(l => (
                                <option key={l.id} value={l.id}>
                                    {l.label}
                                </option>
                            ))}
                        </select>
                    </label>
                </fieldset>


                {/* Age Certification */}
                <fieldset>
                    <legend>Age certification (US)</legend>

                    <label>
                        Certification
                        <select
                            value={draft.certification ?? ''}
                            onChange={e => {
                                const certification = e.target.value;

                                setError('');

                                setDraft(old => ({
                                    ...old,
                                    certification,
                                    ...(certification
                                        ? {
                                            mediaTypes: [
                                                certification.split(':')[0]
                                            ]
                                        }
                                        : {})
                                }));
                            }}
                        >
                            <option value="">
                                Any certification
                            </option>

                            {draft.certification &&
                                !['movie', 'tv'].some(t =>
                                    metadata?.certifications[t].some(c =>
                                        `${t}:${c.certification}` ===
                                        draft.certification
                                    )
                                ) && (
                                    <option value={draft.certification}>
                                        {draft.certification}
                                        {' '}(previous selection)
                                    </option>
                                )}

                            {['movie', 'tv'].map(type => (
                                <optgroup
                                    key={type}
                                    label={
                                        type === 'movie'
                                            ? 'Movies'
                                            : 'TV shows'
                                    }
                                >
                                    {[...(metadata?.certifications[type] ?? [])]
                                        .sort((a, b) => a.order - b.order)
                                        .filter(c =>
                                            /^[A-Z0-9-]+$/.test(c.certification)
                                        )
                                        .map(c => (
                                            <option
                                                key={c.certification}
                                                value={`${type}:${c.certification}`}
                                                title={c.meaning}
                                            >
                                                {c.certification}
                                            </option>
                                        ))}
                                </optgroup>
                            ))}
                        </select>
                    </label>

                    <small>
                        Exact US rating. Choosing one selects its media type;
                        changing media types clears the certification.
                    </small>
                </fieldset>


                {/* Runtime */}
                <fieldset>
                    <legend>Runtime (minutes)</legend>

                    <label>
                        Minimum
                        <input
                            type="number"
                            min="1"
                            step="1"
                            value={draft.minRuntime ?? ''}
                            onChange={e =>
                                update('minRuntime', e.target.value)
                            }
                        />
                    </label>

                    <label>
                        Maximum
                        <input
                            type="number"
                            min="1"
                            step="1"
                            value={draft.maxRuntime ?? ''}
                            onChange={e =>
                                update('maxRuntime', e.target.value)
                            }
                        />
                    </label>

                    <small>
                        Movie duration or reported TV episode duration.
                    </small>
                </fieldset>


                {/* Keywords */}
                <KeywordPicker
                    key={keywordReset}
                    values={draft.keywords}
                    onChange={value => update('keywords', value)}
                />

            </div>


            {/* Loading and Error Messages */}

            {!options && !optionsError && (
                <p role="status">
                    Loading genres and streaming services…
                </p>
            )}

            {optionsError && (
                <p role="alert">
                    {optionsError}{' '}
                    <button
                        type="button"
                        onClick={() => setRetry(value => value + 1)}
                    >
                        Retry options
                    </button>
                </p>
            )}

            {!metadata && !metadataError && (
                <p role="status">
                    Loading languages and certifications…
                </p>
            )}

            {metadataError && (
                <p role="alert">
                    {metadataError}{' '}
                    <button
                        type="button"
                        onClick={() => setMetadataRetry(n => n + 1)}
                    >
                        Retry languages and certifications
                    </button>
                </p>
            )}

            {showSearch && draft.mediaTypes.includes('person') && (
                <p>
                    People appear only with a submitted text search
                    and without title-specific filters.
                </p>
            )}

            {error && (
                <p role="alert">{error}</p>
            )}


            {/* Filter Toolbar */}
            <div className="discovery-toolbar">
                <button
                    type="button"
                    onClick={() => {
                        setDraft({
                            mediaTypes: [...DEFAULT_TYPES]
                        });

                        setKeywordReset(n => n + 1);
                        setError('');
                    }}
                >
                    Reset draft
                </button>

                <button
                    type="button"
                    onClick={onCancel}
                >
                    Cancel
                </button>

                <button type="submit">
                    Apply
                </button>
            </div>
        </form>
    );
}