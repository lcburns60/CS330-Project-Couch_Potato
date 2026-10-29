import {useState} from "react";
import {Link, useNavigate} from "react-router-dom";

import {ApiError, authApi} from "../api/client";
import {FormField, TextInput} from "../components/FormField";

import "./login.css";

export default function SignUpPage() {
    const [form, setForm] = useState({email: "", username: "", password: ""});
    const [error, setError] = useState("");
    const navigate = useNavigate();
    const update = (key) => (event) => setForm({...form, [key]: event.target.value});
    async function submit(event) {
        event.preventDefault();
        setError("");
        try {
            await authApi.register(form);
            navigate("/login", {replace: true});
        } catch (reason) {
            setError(reason instanceof ApiError ? reason.message : "Unable to register.");
        }
    }
    return (
        <main className="login-page">
            <section className="login-container">
                <h1 className="login-title">Sign Up</h1>
                <form className="login-form" onSubmit={submit}>
                    <FormField label="Email" htmlFor="signup-email">
                        <TextInput
                            id="signup-email"
                            type="email"
                            required
                            value={form.email}
                            onChange={update("email")}
                        />
                    </FormField>
                    <FormField label="Username" htmlFor="signup-username">
                        <TextInput
                            id="signup-username"
                            required
                            value={form.username}
                            onChange={update("username")}
                        />
                    </FormField>
                    <FormField label="Password" htmlFor="signup-password">
                        <TextInput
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
                    <button type="submit" className="login-submit">
                        Create account
                    </button>
                    <Link to="/login">Already have an account?</Link>
                </form>
            </section>
        </main>
    );
}
