import {useState} from 'react';
import {mediaKey, useSavedLists} from '../context/MediaListsContext.jsx';

// Same public interface as the original details-page hook, but now shared.
export default function useMediaLists(userId, mediaType, mediaId) {
    const {membership, pending, ready, error, toggle: toggleSaved} = useSavedLists();
    const key = mediaKey(mediaType, mediaId);
    const statusKey = JSON.stringify([userId, key]);
    const [status, setStatus] = useState(null);
    const enabled = Boolean(userId) && ready && ['movie', 'tv'].includes(mediaType);
    const saving = pending.has(`favorite:${key}`) || pending.has(`watchlist:${key}`);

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
