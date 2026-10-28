import React from "react";

export default function LoginPage() {
    return (
        <main>
            <h1>Login to Couch Potato</h1>
            <p>
                <label for="username">Username</label>
                <br />
                <input id="username" type="text" name="username" />
            </p>
            <p>
                <label for="username">Password</label>
                <br />
                <input id="password" type="password" name="password" />
            </p>
            <p>
                <button type="button">Use passkey</button>
                <button type="submit">Login</button>
            </p>
        </main>
    );
}
