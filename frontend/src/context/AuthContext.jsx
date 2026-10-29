import {createContext, useContext, useEffect, useMemo, useState} from "react";

import {authApi} from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({children}) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        authApi
            .session()
            .then((data) => setUser(data.user || null))
            .catch(() => setUser(null))
            .finally(() => setLoading(false));
    }, []);

    const value = useMemo(
        () => ({
            user,
            authenticated: Boolean(user),
            loading,
            async login(credentials) {
                await authApi.login(credentials);
                const data = await authApi.session();
                setUser(data.user || null);
            },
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

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used inside AuthProvider");
    return context;
}
