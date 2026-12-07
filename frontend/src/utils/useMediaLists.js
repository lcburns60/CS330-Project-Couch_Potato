import {useEffect, useState} from "react";
import {userMediaApi} from "../api/client.js";

export default function useMediaLists(userId, mediaType, mediaId) {
    const key = JSON.stringify([userId, mediaType, mediaId]);
    const [state, setState] = useState(null);

    useEffect(() => {
        if (!userId) {
            setState(null);
            return;
        }

        const controller = new AbortController();

        setState({
            key,
            controller,
            favorite: false,
            watchlist: false,
            ready: false,
            saving: false,
            message: ""
        });

        function update(values) {
            if (controller.signal.aborted) return;

            setState(old =>
                old?.controller === controller
                    ? {...old, ...values}
                    : old
            );
        }

        userMediaApi
            .getMembership(mediaType, mediaId, controller.signal)
            .then(data => {
                update({
                    favorite: data.favorite,
                    watchlist: data.watchlist,
                    ready: true
                });
            })
            .catch(error => {
                update({
                    message: error.message
                });
            });

        return () => controller.abort();
    }, [key, userId, mediaType, mediaId]);

    // Do not display another title's saved status.
    const current = state?.key === key ? state : null;

    async function toggle(listType) {
        if (
            !current?.ready ||
            current.saving ||
            !["favorite", "watchlist"].includes(listType)
        ) return;

        const {controller} = current;
        const wasSaved = current[listType];
        const label = listType === "favorite"
            ? "favorites"
            : "watchlist";

        function update(values) {
            if (controller.signal.aborted) return;

            setState(old =>
                old?.controller === controller
                    ? {...old, ...values}
                    : old
            );
        }

        update({
            saving: true,
            message: ""
        });

        try {
            const result = wasSaved
                ? await userMediaApi.removeFromList(
                    listType, mediaType, mediaId
                )
                : await userMediaApi.addToList(
                    listType, mediaType, mediaId
                );

            update({
                [listType]: result.saved,
                message: result.saved
                    ? `Added to your ${label}!`
                    : `Removed from your ${label}.`
            });
        } catch (error) {
            update({
                message: error.message
            });
        } finally {
            update({
                saving: false
            });
        }
    }

    return {
        bookmarked: current?.favorite ?? false,
        watchlisted: current?.watchlist ?? false,
        disabled: !current?.ready || current.saving,
        message: current?.message ?? "",
        toggle
    };
}