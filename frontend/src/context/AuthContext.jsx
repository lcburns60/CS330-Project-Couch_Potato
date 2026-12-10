/**
 * AuthContext.jsx
 *
 * Provides centralized authentication and authenticated user state
 * throughout the application using React Context.
 *
 * Handles session verification, login, logout, username changes,
 * and account deletion through the frontend authentication and
 * account APIs.
 *
 * Public interface:
 *   AuthProvider - Provides authentication state and operations.
 *   useAuth      - Accesses the authentication context.
 */

import {createContext, useContext, useEffect, useMemo, useState} from "react";

import {accountApi, authApi} from "../api/client";

const AuthContext = createContext(null);

/**
 * Provides authentication state and account operations to descendant
 * components.
 *
 * Verifies the existing session when mounted and maintains the current
 * user, authentication status, and initial session loading state.
 *
 * @param {Object} props - Component configuration.
 * @param {React.ReactNode} props.children - Components receiving the context.
 * @returns {JSX.Element} Authentication context provider.
 */
export function AuthProvider({children}) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    // Verify the existing session when the provider first mounts.
    useEffect(() => {
        authApi
            .session()
            .then((data) => setUser(data.user || null))
            .catch(() => setUser(null))
            .finally(() => setLoading(false));
    }, []);

    // Memo the context value to avoid unnecessary changes to its
    // object reference when authentication state has not changed.
    const value = useMemo(
        () => ({
            user,
            authenticated: Boolean(user),
            loading,

            /**
             * Authenticates a user and retrieves their session information.
             *
             * @param {Object} credentials - User login credentials.
             * @returns {Promise<void>} Resolves after updating user state.
             * @throws {Error} If login or session retrieval fails.
             */
            async login(credentials) {
                await authApi.login(credentials);
                const data = await authApi.session();
                setUser(data.user || null);
            },

            /**
             * Changes the authenticated user's username and updates
             * the locally stored user information.
             *
             * @param {string} username - Requested new username.
             * @returns {Promise<Object>} Updated user information.
             * @throws {Error} If the username change fails.
             */
            async changeUsername(username) {
                const data = await accountApi.changeUsername(username);
                setUser(data.user);
                return data.user;
            },

            /**
             * Deletes the authenticated user's account and clears
             * local authentication state upon success.
             *
             * @param {string} password - Current password for verification.
             * @returns {Promise<void>} Resolves after account deletion.
             * @throws {Error} If account deletion fails.
             */
            async deleteAccount(password) {
                await accountApi.deleteAccount(password);
                setUser(null);
            },

            /**
             * Requests termination of the current authenticated session.
             *
             * Clears local user state even if the backend logout
             * request fails.
             *
             * @returns {Promise<void>} Resolves after successful logout.
             * @throws {Error} If the backend logout request fails.
             */
            async logout() {
                try {
                    await authApi.logout();
                } finally {
                    setUser(null);
                }
            }
        }),
        [loading, user]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Accesses authentication state and operations from AuthContext.
 *
 * Must be called within a component located inside AuthProvider.
 *
 * @returns {Object} Authentication state and account operations.
 * @throws {Error} If called outside AuthProvider.
 */
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used inside AuthProvider");
    return context;
}