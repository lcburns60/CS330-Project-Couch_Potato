import {beforeEach, test, expect, vi} from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import sharp from "sharp";

// Mock the database module itself rather than constructing a real pool.
vi.mock("../config/database.js", () => ({
    default: {execute: vi.fn(), getConnection: vi.fn()}
}));

Object.assign(process.env, {
    NODE_ENV: "test", PORT: "5175", FRONTEND_URL: "http://localhost:5173",
    BACKEND_URL: "http://localhost:5175", JWT_SECRET: "dummy-test-secret-not-for-production",
    DB_HOST: "127.0.0.1", DB_USER: "test", DB_PASSWORD: "test", DB_NAME: "test", DB_PORT: "3306",
    TMDB_READ_ACCESS_TOKEN: 'fake-tmdb-token', WATCHMODE_API_KEY: 'fake-watchmode-key'
});
const {default: pool} = await import("../config/database.js");
const {default: app} = await import("../app.js");
const {validateAvatar} = await import("../services/avatar.js");
const passwordHash = await bcrypt.hash("old-password", 4);
const user = {id: 7, username: "tester", email: "test@example.com", session_version: 0, password_hash: passwordHash};
const cookie = `token=${jwt.sign({id: 7, sv: 0}, process.env.JWT_SECRET, {expiresIn: 3600})}`;
let conn;
beforeEach(() => {
    vi.resetAllMocks();
    pool.execute.mockResolvedValue([[user]]);
    conn = {beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn().mockResolvedValue(undefined), release: vi.fn(),
        execute: vi.fn().mockImplementation(async (sql) => sql.includes("FOR UPDATE") ? [[user]] : [{affectedRows: 1}])};
    pool.getConnection.mockResolvedValue(conn);
});

test("requires authentication", async () => {
    expect((await request(app).get("/account/profile")).status).toBe(401);
});
test("session returns email but not password hash", async () => {
    const result = await request(app).get("/auth/test").set("Cookie", cookie);
    expect(result.body.user).toEqual({id: 7, username: "tester", email: "test@example.com"});
});
test("deleted account or obsolete session is rejected", async () => {
    pool.execute.mockResolvedValueOnce([[]]);
    expect((await request(app).get("/auth/test").set("Cookie", cookie)).status).toBe(401);
    pool.execute.mockResolvedValueOnce([[{...user, session_version: 1}]]);
    expect((await request(app).get("/auth/test").set("Cookie", cookie)).status).toBe(401);
});
test("rejects an oversized bio", async () => {
    expect((await request(app).patch("/account/profile").set("Cookie", cookie).send({bio: "x".repeat(501)})).status).toBe(400);
});
test("duplicate username rolls back", async () => {
    conn.execute.mockImplementationOnce(async () => [[user]])
        .mockRejectedValueOnce(Object.assign(new Error("duplicate"), {code: "ER_DUP_ENTRY"}));
    expect((await request(app).patch("/account/username").set("Cookie", cookie).send({username: " taken "})).status).toBe(409);
    expect(conn.rollback).toHaveBeenCalled();
});
test("wrong password prevents deletion", async () => {
    expect((await request(app).delete("/account/data").set("Cookie", cookie).send({password: "wrong"})).status).toBe(401);
    expect(conn.execute).toHaveBeenCalledTimes(1);
    expect(conn.rollback).toHaveBeenCalled();
});
test("clear data commits without deleting the user", async () => {
    const result = await request(app).delete("/account/data").set("Cookie", cookie).send({password: "old-password"});
    expect(result.status).toBe(200);
    const queries = conn.execute.mock.calls.map(c => c[0]);
    expect(queries.some(q => q.includes("DELETE FROM reviews"))).toBe(true);
    expect(queries.some(q => q.includes("DELETE FROM user_media"))).toBe(true);
    expect(queries.some(q => q.includes("DELETE FROM users"))).toBe(false);
    expect(conn.commit).toHaveBeenCalled();
});
test("account deletion rolls back if a data delete fails", async () => {
    conn.execute.mockImplementationOnce(async () => [[user]]).mockRejectedValueOnce(new Error("database failure"));
    expect((await request(app).delete("/account").set("Cookie", cookie).send({password: "old-password"})).status).toBe(500);
    expect(conn.rollback).toHaveBeenCalled();
    expect(conn.commit).not.toHaveBeenCalled();
});
test("password changes store a hash and issue a new session version", async () => {
    const response = await request(app).patch("/account/password").set("Cookie", cookie)
        .send({currentPassword: "old-password", newPassword: "new-password"});
    expect(response.status).toBe(200);
    const update = conn.execute.mock.calls.find(c => c[0].includes("UPDATE users SET password_hash"));
    expect(await bcrypt.compare("new-password", update[1][0])).toBe(true);
    const token = response.headers["set-cookie"][0].split(";")[0].slice(6);
    expect(jwt.verify(token, process.env.JWT_SECRET).sv).toBe(1);
});
test("avatar decoder rejects fake JPEGs and oversized dimensions", async () => {
    await expect(validateAvatar("data:image/jpeg;base64,YWJj")).rejects.toThrow();
    const image = await sharp({create: {width: 257, height: 1, channels: 3, background: "white"}}).jpeg().toBuffer();
    await expect(validateAvatar(`data:image/jpeg;base64,${image.toString("base64")}`)).rejects.toThrow();
    const valid = await sharp({create: {width: 32, height: 32, channels: 3, background: "white"}}).jpeg().toBuffer();
    expect(Buffer.isBuffer(await validateAvatar(`data:image/jpeg;base64,${valid.toString("base64")}`))).toBe(true);
});
