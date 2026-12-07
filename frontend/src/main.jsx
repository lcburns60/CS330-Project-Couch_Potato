import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {BrowserRouter, Route, Routes, Outlet} from "react-router-dom";

import {IconSprite} from "./components/Icon";
import {RedirectIfAuthenticated, RequireAuth} from "./components/RouteGuards";
import {AuthProvider} from "./context/AuthContext";
import {useAuth} from "../context/AuthContext.jsx";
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

function Layout() {
    return (
        <>
            <IconSprite />
            <PageHeader />
            <Outlet />
        </>
    );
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
    {path: "profile/bobbyhill", element: <ProfilePage />},
    {path: "profile/bobbyhill/library", element: <ProfilePage />}
];

function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <Routes>
                    <Route element={<Layout />}>
                        <Route index element={<MainPage />} />
                        <Route element={<RedirectIfAuthenticated />}>
                            <Route path="login" element={<LoginPage />} />
                            <Route path="signup" element={<SignUpPage />} />
                        </Route>
                        {publicRoutes.map((route) => (
                            <Route key={route.path} {...route} />
                        ))}
                        <Route element={<RequireAuth />}>
                            {protectedRoutes.map((route) => (
                                <Route key={route.path} {...route} />
                            ))}
                        </Route>
                    </Route>
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <App />
    </StrictMode>
);
