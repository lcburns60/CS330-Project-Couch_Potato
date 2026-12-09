/**
 * DiscoveryResults.jsx
 *
 * Manages the retrieval and presentation of media discovery results.
 * Displays filtered media, a streaming service directory, or default
 * page content depending on the current discovery state.
 *
 * Supports paginated requests, duplicate prevention, session-based result
 * caching, request cancellation, and error recovery.
 *
 * Components:
 *   FilteredResults    - Retrieves and displays filtered media results.
 *   StreamingServices  - Displays available streaming service providers.
 *   DiscoveryResults   - Selects which content to render based on discovery state.
 */

import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { readResults, writeSession, sessionKey } from '../utils/discoverySession.mjs';
import { filterMedia, getFilterOptions } from '../api/mediaFilter.js';
import { appendUnique, mergeOptions } from '../utils/discoveryState.mjs';
import MediaCards from '../pages/mediacards';
import LoadMoreButton from "./LoadMoreButton";

/**
 * Retrieves and displays media matching the active discovery request.
 *
 * Restores previously loaded results from the session cache when available.
 * Additional pages are appended without introducing duplicate media titles.
 *
 * Mounts with a key derived from the applied filters, search query, and
 * current page path to prevent stale requests from affecting newer searches.
 *
 * @param {Object} props - Component configuration.
 * @param {Object} props.request - Applied discovery filters and search parameters.
 * @param {string} props.title - Heading displayed above the results.
 * @param {string} props.cacheKey - Session storage key for cached results.
 * @param {string} props.requestKey - Serialized identifier for the current request.
 * @returns {JSX.Element} Filtered media results and pagination controls.
 */
function FilteredResults({ request, title, cacheKey, requestKey }) {

    // Restore cached results matching the current discovery request.
    const [snapshot, setSnapshot] = useState(() => readResults(cacheKey, requestKey));

    const items = snapshot?.items ?? [];
    const pageInfo = snapshot?.pageInfo ?? null;

    // A restored snapshot already includes all previously loaded pages.
    // Otherwise, initialize the first page request.
    const [pageRequest, setPageRequest] = useState(() => snapshot ? null : { page: 1 });


    const [loading, setLoading] = useState(!snapshot);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);

    // Retrieve results when a new page is requested or a failed request is retried.
    useEffect(() => {

        
        if (!pageRequest) return;

        // Allow pending requests to be cancelled during component cleanup.
        const controller = new AbortController();

        setLoading(true);
        setError('');

        // Combine the discovery parameters with the current pagination parameters.
        filterMedia({ ...request, ...pageRequest }, { signal: controller.signal })
            .then(data => {

                // Prevent cancelled requests from updating component state.
                if (controller.signal.aborted) return;

                // Separate media results from pagination metadata.
                const { results, ...pageInfo } = data;

                const savedAt = Date.now();

                // Append new results while preventing duplicate media entries.
                setSnapshot(old => ({ requestKey, savedAt,
                    items: appendUnique(old?.items ?? [], results), pageInfo }));
            })

            // Display request errors unless the request was intentionally cancelled.
            .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Unable to load results.'); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });

        // Cancel the pending request when the effect is replaced or unmounted.
        return () => controller.abort();

        
    }, [pageRequest, retry]);

    // Persist accumulated results so they can be restored when revisiting the page.
    useEffect(() => {
        if (snapshot) writeSession(cacheKey, snapshot);
    }, [cacheKey, snapshot]);

    /**
     * Requests the next available page of filtered media results.
     *
     * Prevents overlapping requests and avoids requesting additional pages
     * when the pagination metadata indicates that none remain.
     *
     * @returns {void}
     */
    function loadMore() {
        if (loading || !pageInfo?.hasMore) return;

        setLoading(true);

        // Preserve pagination metadata for the next filtering operation.
        setPageRequest({ page: pageInfo.nextPage, totalPagesByType: pageInfo.totalPagesByType });
    }

    return <>

        {/* Display accumulated media results or an empty section heading. */}
        {items.length > 0 ? <MediaCards sectionTitle={title} items={items} showAll /> : <h2 className="row__title">{title}</h2>}

        {loading && <p className="discovery-message" role="status">Loading results…</p>}

   
        {error && <div className="discovery-message" role="alert">{error} <button type="button" onClick={() => { setLoading(true); setRetry(n => n + 1); }}>Retry</button></div>}

        
        {!loading && !error && items.length === 0 && <p className="discovery-message">{pageInfo?.hasMore ? 'No matches on the loaded pages. More pages are available.' : 'No matching results found.'}</p>}

        {/* Allow additional pages to be loaded when available and no error exists. */}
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

/**
 * Displays a directory of streaming service providers for a specified region.
 *
 * Operates independently of title discovery and retrieves provider metadata
 * through the media filtering API.
 *
 * This component does not provide subscription prices because the TMDB
 * provider metadata used here does not include plan pricing.
 *
 * @param {Object} props - Component configuration.
 * @param {string} props.region - Region code used to retrieve watch providers.
 * @returns {JSX.Element} Streaming service directory.
 */
function StreamingServices({ region }) {

    const [options, setOptions] = useState(null);

    // Track request errors and manual retry attempts.
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);

    // Retrieve streaming service metadata when the region changes or a retry occurs.
    useEffect(() => {
        const controller = new AbortController();

        // Clear previous provider metadata and errors before requesting new data.
        setOptions(null);
        setError('');

        getFilterOptions({ region }, { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setOptions(data); })
            .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Unable to load services.'); });

        // Cancel pending requests when the effect is replaced or unmounted.
        return () => controller.abort();
    }, [region, retry]);

    // Merge provider options into a unified list using provider identifiers.
    const providers = mergeOptions(options, 'providers', 'provider_id', 'provider_name');

    return <section className="discovery-services">
        <h2 className="row__title">Streaming Services ({region})</h2>
        <p>Watch providers listed by TMDB. Plan pricing is not available in this view yet.</p>

        {/* Display the current request status or an appropriate error message. */}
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

/**
 * Selects and renders content according to the current discovery state.
 *
 * Streaming mode displays the streaming service directory. Unfiltered
 * discovery displays the parent component's default content. Otherwise,
 * filtered media results are retrieved and displayed.
 *
 * @param {Object} props - Component configuration.
 * @param {Object} props.discovery - Current discovery state and request parameters.
 * @param {React.ReactNode} props.defaultContent - Content displayed when discovery is inactive.
 * @returns {React.ReactNode} Content corresponding to the current discovery state.
 */
export default function DiscoveryResults({ discovery, defaultContent }) {

    // Use the current route to isolate cached results between pages.
    const { pathname } = useLocation();

    // Streaming service discovery operates independently of title filtering.
    if (discovery.streaming) return <StreamingServices region={discovery.filters.region ?? 'US'} />;

    // Preserve the parent page's default content when discovery is inactive.
    if (!discovery.isFiltered) return defaultContent;

    // Prioritize the search query when generating the results heading,
    // followed by the active category and a generic fallback heading.
    const title = discovery.query ? `Search results for “${discovery.query}”` : discovery.activeCategory || 'Filtered results';

    // Serialize the request to identify the current combination of parameters.
    const requestKey = JSON.stringify(discovery.request);

    // Changing the route or request key remounts FilteredResults, resetting
    // its local state and cancelling requests associated with the previous key.
    // The route-specific cache key allows previously loaded results to be restored.
    return <FilteredResults key={`${pathname}:${requestKey}`} request={discovery.request} title={title}
        requestKey={requestKey} cacheKey={sessionKey(pathname, 'results')} />;
}