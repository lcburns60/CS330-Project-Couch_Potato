/**
 * useLandingSections.js
 *
 * Provides a React hook for retrieving default media sections independently
 * of active discovery filters.
 *
 * Loads media through the frontend TMDB API, assigns missing media types,
 * excludes people from title results, and collects section-specific errors.
 * Cancels outstanding requests when section definitions change or the
 * consuming component unmounts.
 *
 * Public hook: useLandingSections.
 */
import { useEffect, useState } from 'react';
import { tmdbRequest } from '../api/tmdbClient.js';

/**
 * Retrieves media for the supplied landing section definitions.
 *
 * @param {Object[]} definitions - Section configurations.
 * @param {string} definitions[].title - Section heading.
 * @param {string} [definitions[].path] - TMDB endpoint path.
 * @param {string} [definitions[].type] - Fallback media type.
 * @returns {Object} Ordered media sections and request error messages.
 */
export default function useLandingSections(definitions) {
    const [items, setItems] = useState({});
    const [errors, setErrors] = useState([]);
    useEffect(() => {
        const controller = new AbortController();
        for (const { title, path, type } of definitions) {
            if (!path) continue;
            tmdbRequest(path, {}, { signal: controller.signal }).then(data => {
                if (controller.signal.aborted) return;
                const results = (data.results ?? []).map(item => ({ ...item, media_type: item.media_type ?? type }))
                    .filter(item => ['movie', 'tv'].includes(item.media_type));
                setItems(old => ({ ...old, [title]: results }));
            }).catch(error => {
                if (!controller.signal.aborted) setErrors(old => [...old, `${title}: ${error.message}`]);
            });
        }
        return () => controller.abort();
    }, [definitions]);
    return { sections: definitions.map(({ title }) => ({ title, items: items[title] ?? [] })), errors };
}
