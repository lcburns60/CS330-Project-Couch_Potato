/**
 * MediaListsContext.jsx
 *
 * Provides centralized management of the authenticated user's saved
 * favorites and watchlist.
 *
 * Retrieves saved lists through the user media API, maintains local
 * list membership, and synchronizes membership changes with the backend.
 *
 * Uses account-specific component instances to isolate saved media state
 * between authenticated users. Prevents overlapping modifications to the
 * same media entry within a list through per-entry request locks.
 *
 * Public interface:
 *   MediaListsProvider - Provides saved media state and operations.
 *   useSavedLists      - Accesses the saved media context.
 *   mediaKey           - Generates a unique media identifier.
 */

import {
    createContext,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';

import {useAuth} from './AuthContext';
import {userMediaApi} from '../api/client.js';

const Context = createContext(null);

// Supported saved media list types.
const TYPES = ['favorite', 'watchlist'];

/**
 * Generates a consistent identifier for a media entry.
 *
 * Includes the media type to distinguish movies and television shows
 * that may share the same numeric TMDB ID.
 *
 * @param {string} type - Media type, typically 'movie' or 'tv'.
 * @param {number|string} id - TMDB media identifier.
 * @returns {string} Media identifier in the format "type:id".
 */
export const mediaKey = (type, id) => `${type}:${Number(id)}`;

/**
 * Creates an empty saved media list collection.
 *
 * @returns {Object} Empty favorite and watchlist arrays.
 */
const emptyLists = () => ({
    favorite: [],
    watchlist: []
});

/**
 * Provides saved media state and operations for the current account.
 *
 * Remounts the account-specific store when the authenticated account
 * changes, preventing old responses and local state from populating
 * another account's lists.
 *
 * @param {Object} props - Component configuration.
 * @param {React.ReactNode} props.children - Components receiving the context.
 * @returns {JSX.Element} Account-specific saved media provider.
 */
export function MediaListsProvider({children}) {
    const {user} = useAuth();

    return (
        <AccountMediaLists
            key={user?.id ?? 'guest'}
            userId={user?.id}
        >
            {children}
        </AccountMediaLists>
    );
}

/**
 * Manages saved media state for an individual authenticated account.
 *
 * Loads favorites and watchlist entries, maintains membership lookup
 * sets, and exposes operations for modifying saved media.
 *
 * @param {Object} props - Component configuration.
 * @param {number|string|undefined} props.userId - Authenticated user's ID.
 * @param {React.ReactNode} props.children - Components receiving the context.
 * @returns {JSX.Element} Saved media context provider.
 */
function AccountMediaLists({userId, children}) {

    // Saved media collections.
    const [lists, setLists] = useState(emptyLists);

    // Initial list retrieval and error recovery state.
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);

    // Track entries currently undergoing a membership modification.
    // Pending state is exposed to consumers for rendering purposes,
    // while the ref provides immediately available request locks.
    const [pending, setPending] = useState(new Set());
    const locks = useRef(new Set());

    // Retrieve both saved media lists when the account changes
    // or a list retrieval retry is requested.
    useEffect(() => {
        if (!userId) return;

        const controller = new AbortController();

        setReady(false);
        setError('');

        // Retrieve the favorite and watchlist collections concurrently.
        Promise.all(
            TYPES.map(type =>
                userMediaApi.getList(type, controller.signal)
            )
        )
            .then(([favorite, watchlist]) => {
                if (controller.signal.aborted) return;

                setLists({
                    favorite,
                    watchlist
                });

                setReady(true);
            })
            .catch(err => {
                if (!controller.signal.aborted) {
                    setError(
                        err.message || 'Unable to load saved lists.'
                    );
                }
            });

        // Cancel pending list retrieval when the effect is replaced
        // or the account-specific component unmounts.
        return () => controller.abort();
    }, [userId, retry]);

    // Build membership lookup sets for each list.
    // This avoids repeatedly searching the saved media arrays when
    // determining whether individual titles are already saved.
    const membership = useMemo(
        () => Object.fromEntries(
            TYPES.map(type => [
                type,
                new Set(
                    lists[type].map(entry =>
                        mediaKey(entry.mediaType, entry.mediaId)
                    )
                )
            ])
        ),
        [lists]
    );

    /**
     * Toggles a media entry's membership in a saved list.
     *
     * Adds the entry if it is not currently saved or removes it if it
     * already exists. Updates local list state using the backend's
     * returned membership status.
     *
     * Rejects unsupported list types, unsupported media types,
     * invalid identifiers, and overlapping modifications to the
     * same entry within the same list.
     *
     * @param {string} listType - Target list: 'favorite' or 'watchlist'.
     * @param {string} mediaType - Media type: 'movie' or 'tv'.
     * @param {number|string} mediaId - TMDB media identifier.
     * @returns {Promise<boolean|null>} True if saved, false if removed,
     *     or null if the operation was skipped.
     * @throws {Error} If the backend membership modification fails.
     */
    async function toggle(listType, mediaType, mediaId) {

        // Validate list readiness and supported operation types.
        if (
            !ready ||
            !TYPES.includes(listType) ||
            !['movie', 'tv'].includes(mediaType)
        ) {
            return null;
        }

        // Validate that the media ID fits within the supported
        // unsigned 32-bit integer range.
        const id = Number(mediaId);

        if (
            !Number.isSafeInteger(id) ||
            id <= 0 ||
            id > 4294967295 //Hardcoded value shouuld add a constant, but this range is not likely to change
    
        ) {
            return null;
        }

        const key = mediaKey(mediaType, id);

        // Include the list type so the same title can be modified
        // independently in favorites and the watchlist.
        const lockKey = `${listType}:${key}`;

        // Prevent overlapping requests for the same list entry.
        if (locks.current.has(lockKey)) return null;

        locks.current.add(lockKey);
        setPending(old => new Set(old).add(lockKey));

        try {

            // Select the backend operation based on current membership.
            const result = membership[listType].has(key)
                ? await userMediaApi.removeFromList(
                    listType,
                    mediaType,
                    id
                )
                : await userMediaApi.addToList(
                    listType,
                    mediaType,
                    id
                );

            // Synchronize the local list with the backend response.
            setLists(old => {

                // Remove any existing occurrence of the media entry.
                const rest = old[listType].filter(entry =>
                    mediaKey(entry.mediaType, entry.mediaId) !== key
                );

                // Reinsert the entry at the beginning if it is saved.
                // Otherwise, retain the list without that entry.
                return {
                    ...old,
                    [listType]: result.saved
                        ? [{mediaType, mediaId: id}, ...rest]
                        : rest
                };
            });

            return result.saved;

        } finally {

            // Release the request lock regardless of whether
            // the backend operation succeeded or failed.
            locks.current.delete(lockKey);

            setPending(old => {
                const next = new Set(old);
                next.delete(lockKey);
                return next;
            });
        }
    }

    // Expose saved media state and operations to descendant components.
    return (
        <Context.Provider
            value={{
                lists,
                membership,
                ready,
                error,
                pending,
                toggle,

                // Incrementing retry triggers another list retrieval.
                retry: () => setRetry(n => n + 1),

                authenticated: Boolean(userId)
            }}
        >
            {children}
        </Context.Provider>
    );
}

/**
 * Accesses saved media state and operations from the media lists context.
 *
 * Must be called within a component located inside MediaListsProvider.
 *
 * @returns {Object} Saved lists, membership sets, request status,
 *     membership modification operations, and authentication status.
 * @throws {Error} If called outside MediaListsProvider.
 */
export function useSavedLists() {
    const context = useContext(Context);

    if (!context) {
        throw new Error('useSavedLists must be used inside MediaListsProvider');
    }

    return context;
}