
import React from "react";

export default function AccountPage() {
    return (
        <main className="account-settings-page">
            <h1>Your Account</h1>

            <div className="account-email">
                <label htmlFor="email">Email</label>
                <input
                    id="email"
                    type="email"
                    name="email"
                    placeholder="Enter your email"
                />
            </div>

            <div className="account-actions">
                <button type="button">
                    Change password
                </button>

                <button type="button">
                    Add two-factor verification
                </button>

                <button type="button">
                    Language
                </button>

                <button type="button">
                    Delete Account
                </button>
            </div>
        </main>
    );
}
