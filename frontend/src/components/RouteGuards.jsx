import {Navigate, Outlet, useLocation} from "react-router-dom";

import {useAuth} from "../context/AuthContext";

export function RequireAuth() {
    const {authenticated, loading} = useAuth();
    const location = useLocation();
    if (loading) return <p className="route-loading">Checking your session...</p>;
    return authenticated ? <Outlet /> : <Navigate to="/login" replace state={{from: location}} />;
}

export function RedirectIfAuthenticated() {
    const {authenticated, loading} = useAuth();
    if (loading) return <p className="route-loading">Checking your session...</p>;
    return authenticated ? <Navigate to="/home" replace /> : <Outlet />;
}
