/**
 * library.jsx
 *
 * Personal library page. Lets users browse their favorites and watchlist,
 * search, filter, and sort saved titles, and load more matching results.
 */

import {useEffect, useMemo, useRef, useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {useSavedLists, mediaKey} from '../context/MediaListsContext.jsx';
import DiscoveryPanel from '../components/DiscoveryPanel';
import useDiscovery from '../utils/useDiscovery';
import {tmdbRequest} from '../api/tmdbClient.js';
import {filterSavedMedia} from '../api/mediaFilter.js';
import MediaCards from './mediacards';
import './search.css';
import './library.css';

const PAGE_SIZE = 10;
const DETAIL_CONCURRENCY = 4;
const CACHE_TTL = 5 * 60 * 1000;

// Hydrate only the selected list, and reuse details while this page is mounted.
// Full hydration is necessary for exact filtering and sorting across the list.
function useLibraryDetails(entries, enabled) {
    const cache = useRef(new Map());
    const [state, setState] = useState(null);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        const {signal} = controller;
        const details = new Array(entries.length);
        let next = 0;
        let failures = 0;
        // Publish the loaded details, failure count, and loading status.
        function publish(loading) {
            if (!signal.aborted) setState({entries, retry, items: details.filter(Boolean), failures, loading});
        }
        publish(true);
        // Fetch or reuse cached title details until the shared queue is exhausted.
        async function worker() {
            while (!signal.aborted && next < entries.length) {
                const index = next++;
                const {mediaType, mediaId} = entries[index];
                const key = mediaKey(mediaType, mediaId);
                try {
                    const cached = cache.current.get(key);
                    if (cached && Date.now() - cached.time < CACHE_TTL) {
                        details[index] = cached.item;
                    } else {
                        const append = mediaType === 'movie'
                            ? 'keywords,release_dates,watch/providers'
                            : 'keywords,content_ratings,watch/providers';
                        const data = await tmdbRequest(`${mediaType}/${mediaId}`, {append_to_response: append}, {signal});
                        if (signal.aborted) return;
                        const item = {...data, media_type: mediaType};
                        cache.current.set(key, {item, time: Date.now()});
                        details[index] = item;
                    }
                } catch (error) {
                    if (signal.aborted) return;
                    failures++;
                    console.error('Unable to load saved title:', key, error);
                }
            }
        }
        Promise.all(Array.from({length: Math.min(DETAIL_CONCURRENCY, entries.length)}, worker))
            .then(() => publish(false));
        return () => controller.abort();
    }, [entries, enabled, retry]);
    const current = enabled && state?.entries === entries && state.retry === retry ? state : null;
    return {
        items: current?.items ?? [],
        failures: current?.failures ?? 0,
        loading: enabled && (!current || current.loading),
        retry: () => setRetry(n => n + 1)
    };
}

// Render the selected saved list with local filtering and pagination.
export default function LibraryPage() {
    const [params, setParams] = useSearchParams();
    const listType = params.get('list') === 'watchlist' ? 'watchlist' : 'favorite';
    const discovery = useDiscovery();
    const {lists, ready, error, retry} = useSavedLists();
    const entries = lists[listType];
    const details = useLibraryDetails(entries, ready);
    const requestKey = JSON.stringify(discovery.request);
    const [display, setDisplay] = useState({key: '', count: PAGE_SIZE});
    const displayKey = `${listType}:${requestKey}`;
    const count = display.key === displayKey ? display.count : PAGE_SIZE;
    // Recompute locally when filters change; no additional detail requests needed.
    const filtered = useMemo(() => {
        try {
            return {items: filterSavedMedia(details.items, JSON.parse(requestKey)), error: ''};
        } catch (err) {
            return {items: [], error: err.message};
        }
    }, [details.items, requestKey]);
    const title = listType === 'favorite' ? 'Favorites' : 'Watchlist';
    // Switch the active saved list through the URL search parameters.
    function selectList(type) {
        setParams(old => {
            const next = new URLSearchParams(old);
            if (type === 'favorite') next.delete('list');
            else next.set('list', type);
            return next;
        });
    }
    return <main className="library-page">
        <h1 className="library-heading">My Library</h1>

        <div className="library-controls">
            <div className="category-tabs library-tabs"
                role="group"
                aria-label="Saved lists"
            >
                <button
                    type="button"
                    aria-pressed={listType === 'favorite'}
                    className={listType === 'favorite' ? 'discovery-selected' : undefined}
                    onClick={() => selectList('favorite')}
                >
                    Favorites ({lists.favorite.length})
                </button>

                <button
                    type="button"
                    aria-pressed={listType === 'watchlist'}
                    className={listType === 'watchlist' ? 'discovery-selected' : undefined}
                    onClick={() => selectList('watchlist')}
                >
                    Watchlist ({lists.watchlist.length})
                </button>
            </div>

                        <DiscoveryPanel showSearch library discovery={discovery} />
        </div>

        <div className="content">
            {error && (
                <div className="discovery-message" role="alert">
                    {error}
                    <button type="button" onClick={retry}>
                        Retry
                    </button>
                </div>
            )}

            {(!ready && !error || details.loading) && (
                <p className="discovery-message" role="status">
                    Loading your library…
                </p>
            )}

            {details.failures > 0 && (
                <div className="discovery-message" role="alert">
                    Failed to load {details.failures} saved title(s).
                    <button type="button" onClick={details.retry}>
                        Retry
                    </button>
                </div>
            )}

            {filtered.error && (
                <p className="discovery-message" role="alert">
                    {filtered.error}
                </p>
            )}

            {ready && !details.loading && !filtered.error && (
                <>
                    {filtered.items.length === 0 && (
                        <p className="discovery-message">
                            {entries.length === 0
                                ? `Your ${title.toLowerCase()} list is empty.`
                                : "No matching titles found."}
                        </p>
                    )}

                    <MediaCards sections={[{
                        title,
                        items: filtered.items,
                        displayCount: count,
                        showPlaceholders: false,
                        onLoadMore: () => setDisplay({
                            key: displayKey,
                            count: count + PAGE_SIZE
                        })
                    }]} />
                </>
            )}
        </div>
    </main>;
}
