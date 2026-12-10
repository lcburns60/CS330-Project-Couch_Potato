/**
 * signup.jsx
 *
 * Signup page. Lets new users register with an email, username, and password,
 * or navigate to Login if they already have an account.
 */

import {useState} from "react";
import {useNavigate} from "react-router-dom";

import {ApiError, authApi} from "../api/client";
import {FormField} from "../components/FormField";

import "./login.css";

// Render the registration form and manage submission feedback.
export default function SignUpPage() {
    const [form, setForm] = useState({email: "", username: "", password: ""});
    const [error, setError] = useState("");
    const navigate = useNavigate();
    // Create a change handler for a registration field.
    const update = (key) => (event) => setForm({...form, [key]: event.target.value});
    const [submitting, setSubmitting] = useState(false);
    // Register the user, prevent duplicate submissions, and redirect to Login.
    async function submit(event) {
        event.preventDefault();

        // Prevent another submission while registration is in progress.
        if (submitting) return;

        setError("");
        setSubmitting(true);

        try {
            await authApi.register(form);
            navigate("/login", {replace: true});
        } catch (reason) {
            setError(
                reason instanceof ApiError
                    ? reason.message
                    : "Unable to register."
            );
        } finally {
            // Re-enable submission whether registration succeeds or fails.
            setSubmitting(false);
        }
    }
    return (
        <main className="login-page">
            <section className="login-container">
                <h1 className="login-title">Become a Couch Potato</h1>
                <form className="login-form" onSubmit={submit}>
                    <FormField label="Email" htmlFor="signup-email">
                        <input
                            id="signup-email"
                            type="email"
                            required
                            value={form.email}
                            onChange={update("email")}
                        />
                    </FormField>
                    <FormField label="Username" htmlFor="signup-username">
                        <input
                            id="signup-username"
                            required
                            value={form.username}
                            onChange={update("username")}
                        />
                    </FormField>
                    <FormField label="Password" htmlFor="signup-password">
                        <input
                            id="signup-password"
                            type="password"
                            minLength="8"
                            required
                            value={form.password}
                            onChange={update("password")}
                        />
                    </FormField>
                    {error && (
                        <p className="form-error" role="alert">
                            {error}
                        </p>
                    )}
                    <button type="submit" disabled={submitting}>
                            {submitting ? "Signing up..." : "Sign up"}
                    </button>
                    <button type="button" onClick={() => navigate("/login")}>
                        Already have an account?
                    </button>
                </form>
            </section>
        </main>
    );
}
