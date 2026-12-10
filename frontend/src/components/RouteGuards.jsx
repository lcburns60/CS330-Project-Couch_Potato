/**
 * RouteGuards.jsx
 *
 * Provides authentication-based route guards for the application.
 * Uses AuthContext to determine whether users should be granted
 * access to a route or be redirected to login.
 *
 * Public components:
 *   RequireAuth             - Restricts routes to authenticated users.
 *   RedirectIfAuthenticated - Redirects authenticated users away from
 *                             login and registration pages.
 *
 * Both components display a loading message while session
 * authentication is being verified.
 */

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