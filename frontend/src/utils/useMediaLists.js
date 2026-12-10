/**
 * useMediaLists.js
 *
 * Provides a title-specific interface for interacting with the user's
 * favorites and watchlist through MediaListsContext.
 *
 * Exposes current list membership, modification availability, and status
 * messages. Delegates saved-list modifications to the shared context,
 * avoiding duplicate state management and API request logic.
 *
 * Associates operation status messages with the current user and media
 * identifier to prevent unrelated messages from appearing.
 *
 * Public hook: useMediaLists.
 */
import {useState} from 'react';
import {mediaKey, useSavedLists} from '../context/MediaListsContext.jsx';

/**
 * Retrieves saved-list membership and controls for an individual title.
 *
 * @param {number|string|null|undefined} userId - Current user's identifier.
 * @param {string} mediaType - Media type: 'movie' or 'tv'.
 * @param {number|string} mediaId - TMDB media identifier.
 * @returns {Object} Membership status, disabled state, feedback messages,
 *     and the toggle operation.
 */
export default function useMediaLists(userId, mediaType, mediaId) {
    const {membership, pending, ready, error, toggle: toggleSaved} = useSavedLists();
    const key = mediaKey(mediaType, mediaId);
    const statusKey = JSON.stringify([userId, key]);
    const [status, setStatus] = useState(null);
    const enabled = Boolean(userId) && ready && ['movie', 'tv'].includes(mediaType);
    const saving = pending.has(`favorite:${key}`) || pending.has(`watchlist:${key}`);

/**
 * Toggles title membership in a saved list and updates feedback messages.
 * Skips modifications when saving is unavailable or already in progress.
 *
 * @param {string} listType - Target list: 'favorite' or 'watchlist'.
 * @returns {Promise<void>} Resolves after processing the operation.
 */
    async function toggle(listType) {
        if (!enabled || saving) return;
        try {
            const saved = await toggleSaved(listType, mediaType, mediaId);
            if (saved === null) return;
            const label = listType === 'favorite' ? 'favorites' : 'watchlist';
            setStatus({key: statusKey, message: saved ? `Added to your ${label}!` : `Removed from your ${label}.`, error: ''});
        } catch (err) {
            const message = err.message || 'Unable to save title.';
            setStatus({key: statusKey, message, error: message});
        }
    }

    return {
        bookmarked: enabled && membership.favorite.has(key),
        watchlisted: enabled && membership.watchlist.has(key),
        disabled: !enabled || saving,
        message: error || (status?.key === statusKey ? status.message : ''),
        error: status?.key === statusKey ? status.error : '',
        toggle
    };
}
