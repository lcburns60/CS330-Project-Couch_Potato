import {createContext, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {useAuth} from './AuthContext';
import {userMediaApi} from '../api/client.js';

const Context = createContext(null);
const TYPES = ['favorite', 'watchlist'];
export const mediaKey = (type, id) => `${type}:${Number(id)}`;
const emptyLists = () => ({favorite: [], watchlist: []});

// Remount the store when the authenticated account changes; old responses
// cannot populate another account's lists.
export function MediaListsProvider({children}) {
    const {user} = useAuth();
    return <AccountMediaLists key={user?.id ?? 'guest'} userId={user?.id}>
        {children}
    </AccountMediaLists>;
}

function AccountMediaLists({userId, children}) {
    const [lists, setLists] = useState(emptyLists);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [pending, setPending] = useState(new Set());
    const locks = useRef(new Set());

    useEffect(() => {
        if (!userId) return;
        const controller = new AbortController();
        setReady(false);
        setError('');
        Promise.all(TYPES.map(type => userMediaApi.getList(type, controller.signal)))
            .then(([favorite, watchlist]) => {
                if (controller.signal.aborted) return;
                setLists({favorite, watchlist});
                setReady(true);
            })
            .catch(err => {
                if (!controller.signal.aborted) setError(err.message || 'Unable to load saved lists.');
            });
        return () => controller.abort();
    }, [userId, retry]);

    const membership = useMemo(() => Object.fromEntries(TYPES.map(type => [type,
        new Set(lists[type].map(entry => mediaKey(entry.mediaType, entry.mediaId)))
    ])), [lists]);

    async function toggle(listType, mediaType, mediaId) {
        if (!ready || !TYPES.includes(listType) || !['movie', 'tv'].includes(mediaType)) return null;
        const id = Number(mediaId);
        if (!Number.isSafeInteger(id) || id <= 0 || id > 4294967295) return null;
        const key = mediaKey(mediaType, id);
        const lockKey = `${listType}:${key}`;
        if (locks.current.has(lockKey)) return null;
        locks.current.add(lockKey);
        setPending(old => new Set(old).add(lockKey));
        try {
            const result = membership[listType].has(key)
                ? await userMediaApi.removeFromList(listType, mediaType, id)
                : await userMediaApi.addToList(listType, mediaType, id);
            setLists(old => {
                const rest = old[listType].filter(entry => mediaKey(entry.mediaType, entry.mediaId) !== key);
                return {...old, [listType]: result.saved ? [{mediaType, mediaId: id}, ...rest] : rest};
            });
            return result.saved;
        } finally {
            locks.current.delete(lockKey);
            setPending(old => {
                const next = new Set(old);
                next.delete(lockKey);
                return next;
            });
        }
    }

    return <Context.Provider value={{lists, membership, ready, error, pending, toggle,
        retry: () => setRetry(n => n + 1), authenticated: Boolean(userId)}}>
        {children}
    </Context.Provider>;
}

export function useSavedLists() {
    const context = useContext(Context);
    if (!context) throw new Error('useSavedLists must be used inside MediaListsProvider');
    return context;
}
