import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { readResults, writeSession, sessionKey } from '../utils/discoverySession.mjs';
import { filterMedia, getFilterOptions } from '../api/mediaFilter.js';
import { appendUnique, mergeOptions } from '../utils/discoveryState.mjs';
import MediaCards from '../pages/mediacards';
import LoadMoreButton from "./LoadMoreButton";

// Mount with a key derived from applied filters + query, so stale pages cannot
// append to a newer search. Abort when the key changes or the page unmounts.
function FilteredResults({ request, title, cacheKey, requestKey }) {
    const [snapshot, setSnapshot] = useState(() => readResults(cacheKey, requestKey));
    const items = snapshot?.items ?? [];
    const pageInfo = snapshot?.pageInfo ?? null;
    // A restored snapshot already includes all previously loaded pages.
    const [pageRequest, setPageRequest] = useState(() => snapshot ? null : { page: 1 });
    const [loading, setLoading] = useState(!snapshot);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!pageRequest) return;
        const controller = new AbortController();
        setLoading(true);
        setError('');
        filterMedia({ ...request, ...pageRequest }, { signal: controller.signal })
            .then(data => {
                if (controller.signal.aborted) return;
                const { results, ...pageInfo } = data;
                const savedAt = Date.now();
                setSnapshot(old => ({ requestKey, savedAt,
                    items: appendUnique(old?.items ?? [], results), pageInfo }));
            })
            .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Unable to load results.'); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
        // request is immutable for the lifetime of this keyed component.
    }, [pageRequest, retry]);
    useEffect(() => {
        if (snapshot) writeSession(cacheKey, snapshot);
    }, [cacheKey, snapshot]);
    function loadMore() {
        if (loading || !pageInfo?.hasMore) return;
        setLoading(true);
        setPageRequest({ page: pageInfo.nextPage, totalPagesByType: pageInfo.totalPagesByType });
    }
    return <>
        {items.length > 0 ? <MediaCards sectionTitle={title} items={items} showAll /> : <h2 className="row__title">{title}</h2>}
        {loading && <p className="discovery-message" role="status">Loading results…</p>}
        {error && <div className="discovery-message" role="alert">{error} <button type="button" onClick={() => { setLoading(true); setRetry(n => n + 1); }}>Retry</button></div>}
        {!loading && !error && items.length === 0 && <p className="discovery-message">{pageInfo?.hasMore ? 'No matches on the loaded pages. More pages are available.' : 'No matching results found.'}</p>}
        {!error && pageInfo?.hasMore && (
            <LoadMoreButton
                disabled={loading}
                onClick={loadMore}
            >
                {loading ? "Loading..." : "Load More"}
            </LoadMoreButton>
        )}
            </>;
}

// Separate directory, deliberately not a title-discovery query. TMDB does not
// supply subscription prices here; a future pricing view can replace this.
function StreamingServices({ region }) {
    const [options, setOptions] = useState(null);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        setOptions(null);
        setError('');
        getFilterOptions({ region }, { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setOptions(data); })
            .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Unable to load services.'); });
        return () => controller.abort();
    }, [region, retry]);
    const providers = mergeOptions(options, 'providers', 'provider_id', 'provider_name');
    return <section className="discovery-services">
        <h2 className="row__title">Streaming Services ({region})</h2>
        <p>Watch providers listed by TMDB. Plan pricing is not available in this view yet.</p>
        {!options && !error && <p role="status">Loading services…</p>}
        {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
        {options && !providers.length && <p>No providers found.</p>}
        <ul className="discovery-provider-grid">{providers.map(provider => <li key={provider.id}>
            {provider.logo && <img src={`https://image.tmdb.org/t/p/w185${provider.logo}`} alt="" loading="lazy" />}
            <span>{provider.label}</span>
        </li>)}</ul>
        <p className="discovery-provider-credit">Watch provider data from TMDB / JustWatch.</p>
    </section>;
}

export default function DiscoveryResults({ discovery, defaultContent }) {
    const { pathname } = useLocation();
    if (discovery.streaming) return <StreamingServices region={discovery.filters.region ?? 'US'} />;
    if (!discovery.isFiltered) return defaultContent;
    const title = discovery.query ? `Search results for “${discovery.query}”` : discovery.activeCategory || 'Filtered results';
    const requestKey = JSON.stringify(discovery.request);
    return <FilteredResults key={`${pathname}:${requestKey}`} request={discovery.request} title={title}
        requestKey={requestKey} cacheKey={sessionKey(pathname, 'results')} />;
}
