/**
 * src/main.jsx
 *
 * Entry point and central routing configuration for the Couch Potato frontend.
 * Initializes the React application, establishes global context providers,
 * and defines navigation between pages using React Router.
 *
 * Responsibilities:
 * - Mount the React application to the root DOM element using StrictMode.
 * - Provide global authentication and saved-media list state through
 *   AuthProvider and MediaListsProvider, respectively.
 * - Configure client-side navigation through BrowserRouter.
 * - Define public, and authenticated routes.
 * - Redirect authenticated users away from login and registration pages.
 * - Prevent unauthenticated users from accessing protected pages.
 * - Provide a shared layout containing the navigation header and icon sprite
 *   for authenticated pages.
 * - Restrict profile and library routes to the currently authenticated user.
 * - Display a 404 page when the requested route does not exist.
 *
 * Route guards enforce client-side navigation restrictions. Authentication
 * and authorization is also enforced by the backend API.
 */
import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {BrowserRouter, Route, Routes, Outlet, Navigate, useParams} from "react-router-dom";

import {IconSprite} from "./components/Icon";
import {RedirectIfAuthenticated, RequireAuth} from "./components/RouteGuards";
import {AuthProvider, useAuth} from "./context/AuthContext";
import {MediaListsProvider} from "./context/MediaListsContext";
import LibraryPage from "./pages/library";
import AccountPage from "./pages/account";
import PageHeader from "./pages/header";
import HomePage from "./pages/home";
import LoginPage from "./pages/login";
import MainPage from "./pages/main";
import MovieTv from "./pages/movietv";
import ProfilePage from "./pages/profile";
import ReviewPage from "./pages/review";
import SearchPage from "./pages/search";
import SignUpPage from "./pages/signup";

// Render the shared icon sprite, navigation header, and active child route.
function Layout() {
    return (
        <>
            <IconSprite />
            <PageHeader />
            <Outlet />
        </>
    );
}

/**
 * Restricts profile and library navigation to the authenticated user's account.
 * Redirects unauthenticated users to the login page and redirects users
 * requesting another username to their own corresponding page.
 *
 * @param {Object} props - Route configuration properties.
 * @param {boolean} [props.library=false] - Render the library page instead
 * of the profile page when true.
 */
function OwnProfileRoute({library = false}) {
    const {user} = useAuth();
    const {username} = useParams();

    if (!user?.username) return <Navigate to="/login" replace />;

    if (username !== user.username) {
        return <Navigate to={`/profile/${encodeURIComponent(user.username)}${library ? "/library" : ""}`} replace />;
    }

    return library ? <LibraryPage /> : <ProfilePage />;
}

const publicRoutes = [];

const protectedRoutes = [
    {path: "search", element: <SearchPage />},
    {path: "shows/:slug/reviews/new", element: <ReviewPage />},
    {path: "movies/:slug/reviews/new", element: <ReviewPage />},
    {path: "shows/:slug", element: <MovieTv />},
    {path: "movies/:slug", element: <MovieTv />},
    {path: "home", element: <HomePage />},
    {path: "account", element: <AccountPage />},
    {path: "profile/:username", element: <OwnProfileRoute />},
    {path: "profile/:username/library", element: <OwnProfileRoute library /> }
];

// Initialize global context providers and configure application routes and access guards.
function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <MediaListsProvider>
                    <Routes>
                        {/* Landing page */}
                        <Route index element={<MainPage />} />

                        {/* Guest-only pages */}
                        <Route element={<RedirectIfAuthenticated />}>
                            <Route path="login" element={<LoginPage />} />
                            <Route path="signup" element={<SignUpPage />} />
                        </Route>

                        {/* Public pages */}
                        {publicRoutes.map((route) => (
                            <Route key={route.path} {...route} />
                        ))}

                        {/* Authenticated pages with shared header */}
                        <Route element={<RequireAuth />}>
                            <Route element={<Layout />}>
                                {protectedRoutes.map((route) => (
                                    <Route key={route.path} {...route} />
                                ))}
                            </Route>
                        </Route>

                        {/* Handle nonexistent routes */}
                        <Route
                            path="*"
                            element={
                                <main>
                                    <h1>404 - Page Not Found</h1>
                                    <p>The requested page does not exist.</p>
                                </main>
                            }
                        />
                    </Routes>
                </MediaListsProvider>
            </BrowserRouter>
        </AuthProvider>
    );
}

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <App />
    </StrictMode>
);
