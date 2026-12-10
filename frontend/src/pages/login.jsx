/**
 * login.jsx
 *
 * Login page. Lets existing users sign in with a username and password
 * or navigate to the signup page. Passkey login is a placeholder.
 */

import axios from "axios";
import {React, useState} from "react";
import {useLocation, useNavigate} from "react-router-dom";

import {ApiError} from "../api/client";
import {FormField} from "../components/FormField";
import {useAuth} from "../context/AuthContext";

import "./login.css";

// Render the login form and manage authentication feedback.
export default function LoginPage({setAuthenticated}) {
    const {login} = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    // Authenticate the user and redirect to the requested page or Home.
    async function handleLogin(event) {
        event.preventDefault();
        setError("");
        setSubmitting(true);
        try {
            await login({username, password});
            navigate(location.state?.from?.pathname || "/home", {replace: true});
        } catch (reason) {
            setError(reason instanceof ApiError ? reason.message : "Unable to reach the server.");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <main className="login-page">
            <section className="login-container">
                <h1 className="login-title">Login to Couch Potato</h1>
                <form className="login-form" onSubmit={handleLogin}>
                    <FormField label="Username" htmlFor="login-username">
                        <input
                            id="login-username"
                            name="username"
                            type="text"
                            autoComplete="username"
                            value={username}
                            onChange={(event) => setUsername(event.target.value)}
                            required
                        />
                    </FormField>
                    <FormField label="Password" htmlFor="login-password">
                        <input
                            id="login-password"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                        />
                    </FormField>
                    {error && (
                        <p className="form-error" role="alert">
                            {error}
                        </p>
                    )}
                    <p className="button-group">
                        <button
                            type="button"
                            onClick={() => alert("Passkey login has not been connected yet.")}
                        >
                            Use passkey
                        </button>
                        <button type="submit" disabled={submitting}>
                            {submitting ? "Logging in..." : "Login"}
                        </button>
                    </p>
                    <button type="button" onClick={() => navigate("/signup")}>
                        Don't have an account?
                    </button>
                </form>
            </section>
        </main>
    );
}