
import React, { useState } from "react";
import "./login.css";

function LoginPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");

    function handleLogin(event) {
        event.preventDefault();

        // Authentication is not connected yet.
        // This confirms the form passed browser validation.
        console.log("Login form submitted for:", email);
    }

    return (
        <main className="login-page">
            <section className="login-container">
                <h1 className="login-title">Login</h1>

                <form
                    className="login-form"
                    onSubmit={handleLogin}
                >
                    <label htmlFor="login-email">
                        Email
                    </label>

                    <input
                        id="login-email"
                        name="email"
                        type="email"
                        placeholder="Enter your email"
                        autoComplete="email"
                        value={email}
                        onChange={(event) =>
                            setEmail(event.target.value)
                        }
                        required
                    />

                    <label htmlFor="login-password">
                        Password
                    </label>

                    <input id="login-password" name="password" type="password" placeholder="Enter your password" autoComplete="current-password" value={password}
                        onChange={(event) =>
                            setPassword(event.target.value)
                        }
                        required
                    />

                    <button type="submit" className="login-submit">Login</button>
                </form>
            </section>
        </main>
    );
}

export default LoginPage;
