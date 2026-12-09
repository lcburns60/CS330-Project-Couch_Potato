import {test, vi} from "vitest";
import assert from "node:assert/strict";
import request from "supertest";

vi.mock("../config/database.js", () => ({ default: { execute: vi.fn(), getConnection: vi.fn() } }));

// Dummy environment variables for testing.
// No real credentials or database connections are needed.
Object.assign(process.env, {
    NODE_ENV: "test",
    PORT: "5175",
    FRONTEND_URL: "http://localhost:5173",
    BACKEND_URL: "http://localhost:5175",
    JWT_SECRET: "dummy-test-secret-not-for-production",
    DB_HOST: "127.0.0.1",
    DB_USER: "test",
    DB_PASSWORD: "test",
    DB_NAME: "test",
    DB_PORT: "3306",
    TMDB_READ_ACCESS_TOKEN: 'fake-tmdb-token',
    WATCHMODE_API_KEY: 'fake-watchmode-key',
});

// Import app after setting the environment variables.
const { default: app } = await import("../app.js");

// Verify that the backend is healthy.
test("Health endpoint returns HTTP 200", async () => {
    const response = await request(app).get("/health");

    assert.equal(response.status, 200);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.env, "test");
});

// Verify that invalid routes return HTTP 404.
test("Nonexistent route returns HTTP 404", async () => {
    const response = await request(app).get("/nonexistent");

    assert.equal(response.status, 404);
});

// Verify that malformed JSON is rejected.
test("Invalid JSON returns HTTP 400", async () => {
    const response = await request(app)
        .post("/auth/signup")
        .set("Content-Type", "application/json")
        .send("{invalid json}");

    assert.equal(response.status, 400);
});
