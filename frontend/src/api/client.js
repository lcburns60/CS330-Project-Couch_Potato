const API_BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:5175")
  .replace(/\/$/, "");
export class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.data = data;
    }
}

export async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        credentials: "include",
        headers: {
            ...(options.body ? {"Content-Type": "application/json"} : {}),
            ...options.headers
        },
        body:
            options.body && typeof options.body !== "string"
                ? JSON.stringify(options.body)
                : options.body
    });
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("json") ? await response.json() : await response.text();
    if (!response.ok) {
        const message = typeof data === "object" && data?.error ? data.error : "Request failed";
        throw new ApiError(message, response.status, data);
    }
    return data;
}

export const authApi = {
    session: () => apiRequest("/auth/test"),
    login: (credentials) => apiRequest("/auth/login", {method: "POST", body: credentials}),
    logout: () => apiRequest("/auth/logout", {method: "POST"}),
    register: (details) => apiRequest("/auth/register", {method: "POST", body: details})
};
