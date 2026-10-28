import {StrictMode, useEffect, useState, Naivgate} from "react";
import {createRoot} from "react-dom/client";
import {Routes, Route, BrowserRouter, Outlet, Navigate} from "react-router-dom";

import AccountPage from "./pages/account";
import PageHeader from "./pages/header";
import HomePage from "./pages/home";
import LoginPage from "./pages/login";
import MainPage from "./pages/main";
import MovieTv from "./pages/movietv";
import ProfilePage from "./pages/profile";
import ReviewPage from "./pages/review";
import SearchPage from "./pages/search";

const API_URL = import.meta.env.VITE_BACKEND_API_URL;

function Layout() {
    return (
        <>
            <PageHeader />
            <Outlet />
        </>
    );
}

function App() {
    const [authenticated, setAuthenticated] = useState(false);
    const [checkingAuth, setCheckingAuth] = useState(true);

    // ask backend once during statup, whether session is valid
    useEffect(() => {
        async function verifyAuth() {
            try {
                const res = await fetch(`${API_URL}/auth/test`, {
                    credentials: "include" // send the HTTP-only cookie
                });
                setAuthenticated(res.ok);
            } catch {
                setAuthenticated(false); // backend unreachable: treat as logged out
            } finally {
                setCheckingAuth(false);
            }
        }
        verifyAuth();
    }, []);

    if (checkingAuth) {
        return <p>Checking your session...</p>;
    }

    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Layout />}>
                    <Route index element={<MainPage />} />
                    <Route path="/search" element={<SearchPage />} />
                    <Route path="/movie-tv" element={<MovieTv />} />
                    <Route path="/show/buffy-the-vampire-slayer/reviews" element={<ReviewPage />} />
                    <Route
                        path="/login"
                        element={
                            authenticated ? (
                                <Navigate to="/home" replace />
                            ) : (
                                <LoginPage setAuthenticated={setAuthenticated} />
                            )
                        }
                    />
                    {/* <Route
                        path="register"
                        element={authenticated ? <Navigate to="/home" replace /> : <RegisterPage />}
                    /> */}
                    <Route
                        path="home"
                        element={
                            authenticated ? (
                                <HomePage setAuthenticated={setAuthenticated} />
                            ) : (
                                <Naivgate to="/login" replace />
                            )
                        }
                    />
                    <Route
                        path="account"
                        element={authenticated ? <AccountPage /> : <Navigate to="/login" replace />}
                    />
                    <Route
                        path="profile/bobbyhill"
                        element={authenticated ? <ProfilePage /> : <Navigate to="/login" replace />}
                    />
                </Route>
            </Routes>
        </BrowserRouter>
    );
}
createRoot(document.getElementById("root")).render(
    <StrictMode>
        <App />
    </StrictMode>
);
