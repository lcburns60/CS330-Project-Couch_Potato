/**
 * LoginPage.jsx
 *
 * Keeps the original login markup, class names, and login.css styling.
 * Adds cookie-based authentication: on success the backend sets an
 * HTTP-only cookie, then we mark the app as authenticated and go to /home.
 *
 * NOTE:
 * - Requests must use `withCredentials: true` so the browser stores the cookie.
 * - Backend auth routes are mounted at `/auth/*`, so the URL is `/auth/login`.
 * - This component must be rendered inside a <Router> and receive the
 *   `setAuthenticated` prop from its parent.
 */

import axios from "axios";
import React, {useState} from "react";
import {useNavigate} from "react-router-dom";

import "./login.css";

// Base URL of the backend (e.g., http://localhost:5175), from frontend/.env
const API_URL = import.meta.env.VITE_BACKEND_API_URL;

function LoginPage({setAuthenticated}) {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const navigate = useNavigate();

    async function handleLogin(event) {
        event.preventDefault();

        try {
            await axios.post(
                `${API_URL}/auth/login`,
                {username, password},
                {withCredentials: true} // lets the browser store the HTTP-only cookie
            );

            // axios only gets here for 2xx responses; errors jump to catch
            setAuthenticated(true);
            navigate("/home", {replace: true});
        } catch (error) {
            if (error.response?.status === 401) {
                alert("Invalid credentials");
            } else {
                // No response at all usually means the backend isn't running,
                // the URL is wrong, or CORS blocked the request
                console.error("Login failed:", error);
                alert(
                    error.response?.data?.error ??
                        "Unable to reach the server. Is the backend running?"
                );
            }
        }
    }

    return (
        <main className="login-page">
            <section className="login-container">
                <h1 className="login-title">Login</h1>

                <form className="login-form" onSubmit={handleLogin}>
                    <label htmlFor="login-username">Username</label>

                    <input
                        id="login-username"
                        name="username"
                        type="text"
                        placeholder="Enter your username"
                        autoComplete="username"
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        required
                    />

                    <label htmlFor="login-password">Password</label>

                    <input
                        id="login-password"
                        name="password"
                        type="password"
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                    />

                    <button type="submit" className="login-submit">
                        Login
                    </button>
                </form>
            </section>
        </main>
    );
}

export default LoginPage;
