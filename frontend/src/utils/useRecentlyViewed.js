/**
 * useRecentlyViewed.js
 *
 * Provides a React hook for retrieving the authenticated user's recently
 * viewed media and associated TMDB title details.
 *
 * Retrieves viewing history through the user media API and hydrates
 * media records in batches of ten. Publishes completed batches
 * progressively and skips individual title requests that fail.
 *
 * Cancels outstanding requests when the authenticated account changes
 * or the consuming component unmounts. Prevents another account's
 * viewing history from appearing during account transitions.
 *
 * Public hook: useRecentlyViewed.
 */
import { useEffect, useState } from 'react';
import { userMediaApi } from '../api/client.js';
import { tmdbRequest } from '../api/tmdbClient.js';
import { useAuth } from '../context/AuthContext.jsx';

const BATCH_SIZE = 10;

/**
 * Retrieves and maintains recently viewed media for the current user.
 *
 * @returns {Object} Recently viewed media items, request error,
 *     and authentication status.
 */
export default function useRecentlyViewed() {
    const { user } = useAuth();
    const userId = user?.id;

    const [history, setHistory] = useState({
        userId: null,
        items: [],
        error: null
    });

    useEffect(() => {
        setHistory({
            userId,
            items: [],
            error: null
        });

        // Do not request viewing history for logged-out users.
        if (!userId) return;

        const controller = new AbortController();
        const { signal } = controller;

        /**
         * Retrieves viewing history and hydrates title details in batches.
         * Updates history state progressively while skipping failed detail requests.
         *
         * @returns {Promise<void>} Resolves after processing the viewing history
         *     or handling a retrieval failure.
         */
        async function loadRecentlyViewed() {
            try {
                const entries = await userMediaApi.getRecent(signal);
                const items = [];

                // Retrieve title details in small batches.
                for (let i = 0; i < entries.length; i += BATCH_SIZE) {
                    if (signal.aborted) return;

                    const batch = entries.slice(i, i + BATCH_SIZE);

                    const results = await Promise.allSettled(
                        batch.map(async ({ mediaType, mediaId }) => {
                            const data = await tmdbRequest(
                                `${mediaType}/${mediaId}`,
                                {},
                                { signal }
                            );

                            return {
                                ...data,
                                media_type: mediaType
                            };
                        })
                    );

                    for (const result of results) {
                        if (result.status === 'fulfilled') {
                            items.push(result.value);
                        }
                    }

                    // Display completed batches immediately.
                    if (!signal.aborted) {
                        setHistory({
                            userId,
                            items: [...items],
                            error: null
                        });
                    }
                }
            } catch (error) {
                if (!signal.aborted) {
                    setHistory({
                        userId,
                        items: [],
                        error: error.message
                    });
                }
            }
        }

        loadRecentlyViewed();

        return () => controller.abort();
    }, [userId]);

    // Prevent another user's history from briefly appearing
    // when switching accounts.
    const isCurrentUser = userId && history.userId === userId;

    return {
        items: isCurrentUser ? history.items : [],
        error: isCurrentUser ? history.error : null,
        authenticated: Boolean(userId)
    };
}