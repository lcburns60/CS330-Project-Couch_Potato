import axios from "axios";
import {React, useState} from "react";
import {useLocation, useNavigate} from "react-router-dom";

import {ApiError} from "../api/client";
import {FormField, TextInput} from "../components/FormField";
import {useAuth} from "../context/AuthContext";

import "./login.css";

export default function LoginPage({setAuthenticated}) {
    const {login} = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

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
                <h1>Login to Couch Potato</h1>
                <form className="login-form" onSubmit={handleLogin}>
                    <FormField label="Username" htmlFor="login-username">
                        <TextInput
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
                        <TextInput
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
                    <div className="login-actions">
                        <button
                            type="button"
                            onClick={() => alert("Passkey login has not been connected yet.")}
                        >
                            Use passkey
                        </button>
                        <button type="submit" disabled={submitting}>
                            {submitting ? "Logging in..." : "Login"}
                        </button>
                    </div>
                </form>
            </section>
        </main>
    );
}
