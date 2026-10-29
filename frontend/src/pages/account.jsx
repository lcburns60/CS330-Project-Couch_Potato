import React from "react";

export default function AccountPage() {
    return (
        <main>
            <h1>Your Account</h1>
            <p>
                <label htmlFor="email">Email</label>
                <br />
                <input id="email" type="email" name="email" />
            </p>
            <p>
                <button type="button">Change password</button>
            </p>
            <p>
                <button type="button">Add two-factor verification</button>
            </p>
            <p>
                <button type="button">Language</button>
            </p>
            <p>
                <button type="button">Delete Account</button>
            </p>
        </main>
    );
}
