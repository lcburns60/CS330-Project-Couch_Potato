import React, { useState } from "react";

export default function LoginPage() {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");

    function handleLogin(event) {
        event.preventDefault();
        alert("Login authentication has not been connected yet.");
    }

    return (
        <main className="login-page">
            <h1>Login to Couch Potato</h1>

            <form className="login-form" onSubmit={handleLogin}>
                <div className="login-field">
                    <label htmlFor="username">Username</label>
                    <input
                        id="username"
                        type="text"
                        name="username"
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        placeholder="Enter your username"
                        required
                    />
                </div>

                <div className="login-field">
                    <label htmlFor="password">Password</label>
                    <input
                        id="password"
                        type="password"
                        name="password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="Enter your password"
                        required
                    />
                </div>

                <div className="login-actions">
                    <button type="button" onClick={() =>
                        alert("Passkey login has not been connected yet.")
                    }>
                        Use passkey
                    </button>

                    <button type="submit">Login</button>
                </div>
            </form>
        </main>
    );
}
