// No TMDB token or key belongs in this file or any VITE_ variable.
const API_BASE_URL = import.meta.env.VITE_API_BASE.replace(/\/$/, "");
  
export async function tmdbRequest(path, params = {}, { signal } = {}) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== "") {
            query.set(key, String(value));
        }
    }
    const suffix = query.size ? `?${query}` : "";
    const response = await fetch(
    `${API_BASE_URL}/api/tmdb/${path}${suffix}`,
    {
        signal,
        credentials: "include"
    }
);
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const error = new Error(data.error || `TMDB request failed: HTTP ${response.status}`);
        error.status = response.status;
        error.retryAfter = response.headers.get("Retry-After");
        throw error;
    }
    return response.json();
}
