import { useEffect, useState } from 'react';
import { tmdbRequest } from '../api/tmdbClient.js';

// Keep existing landing rows independent of active filters. Never show people
// in default title rows (trending/all can return them).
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
