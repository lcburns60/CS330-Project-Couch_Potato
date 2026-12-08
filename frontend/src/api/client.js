const API_URL = import.meta.env.VITE_API_BASE.replace(/\/$/, "");

if (!API_URL) {
    throw new Error("Missing required environment variable: VITE_API_BASE");
}

export class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.data = data;
    }
}

export async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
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

export const userMediaApi = {
    getRecent: (signal) =>
        apiRequest("/user-media/recent", {signal}),

    recordView: (mediaType, mediaId) =>
        apiRequest("/user-media/recent", {
            method: "POST",
            body: {
                mediaType,
                mediaId
            }
        }),

    getList: (listType, signal) =>
        apiRequest(`/user-media/lists/${listType}`, {
            signal
        }),

    getMembership: (mediaType, mediaId, signal) =>
        apiRequest(
            `/user-media/membership/${mediaType}/${mediaId}`,
            {signal}
        ),

    addToList: (listType, mediaType, mediaId) =>
        apiRequest(
            `/user-media/lists/${listType}/${mediaType}/${mediaId}`,
            {method: "PUT"}
        ),

    removeFromList: (listType, mediaType, mediaId) =>
        apiRequest(
            `/user-media/lists/${listType}/${mediaType}/${mediaId}`,
            {method: "DELETE"}
        )
};

// All of these routes operate on the authenticated user, never a supplied user ID.
export const accountApi = {
    getProfile: (signal) => apiRequest("/account/profile", {signal}),
    updateBio: (bio) => apiRequest("/account/profile", {
        method: "PATCH", body: {bio}
    }),
    updateAvatar: (imageDataUrl) => apiRequest("/account/avatar", {
        method: "PUT", body: {imageDataUrl}
    }),
    removeAvatar: () => apiRequest("/account/avatar", {method: "DELETE"}),
    changeUsername: (username) => apiRequest("/account/username", {
        method: "PATCH", body: {username}
    }),
    changePassword: (currentPassword, newPassword) => apiRequest("/account/password", {
        method: "PATCH", body: {currentPassword, newPassword}
    }),
    clearData: (password) => apiRequest("/account/data", {
        method: "DELETE", body: {password}
    }),
    deleteAccount: (password) => apiRequest("/account", {
        method: "DELETE", body: {password}
    })
};
