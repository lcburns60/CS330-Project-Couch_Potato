import { beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

// Use an in-memory database double: even an unexpected query cannot contact Azure.
vi.mock('../../config/database.js', () => ({
    default: { execute: vi.fn(), getConnection: vi.fn() }
}));
Object.assign(process.env, {
    NODE_ENV: 'test', PORT: '5175', FRONTEND_URL: 'http://localhost:5173',
    BACKEND_URL: 'http://localhost:5175', JWT_SECRET: 'unit-test-only-secret',
    DB_HOST: '127.0.0.1', DB_USER: 'test', DB_PASSWORD: 'test', DB_NAME: 'test', DB_PORT: '3306',
    TMDB_READ_ACCESS_TOKEN: "fake-tmdb-token",WATCHMODE_API_KEY: "fake-watchmode-key",
});
export const { default: pool } = await import('../../config/database.js');
export const { default: app } = await import('../../app.js');
export const user = { id: 7, username: 'tester', email: 'test@example.com', session_version: 0,
    password_hash: await bcrypt.hash('old-password', 4) };
export function token(payload = { id: 7, sv: 0 }, options = { expiresIn: 3600 }) {
    return jwt.sign(payload, process.env.JWT_SECRET, options);
}
export const cookie = `token=${token()}`;
export const http = () => request(app);
export const authenticated = (method, path) => http()[method](path).set('Cookie', cookie);
export const dbError = (code) => Object.assign(new Error('simulated database error'), { code });
export const connection = {
    beginTransaction: vi.fn(), execute: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn()
};
export const locked = () => [[user]];
export const written = () => [{ affectedRows: 1, insertId: 42 }];

beforeEach(() => {
    vi.resetAllMocks();
    pool.execute.mockResolvedValue(locked());
    pool.getConnection.mockResolvedValue(connection);
    connection.beginTransaction.mockResolvedValue(undefined);
    connection.commit.mockResolvedValue(undefined);
    connection.rollback.mockResolvedValue(undefined);
    connection.execute.mockImplementation(async sql => sql.includes('FOR UPDATE') ? locked() : written());
    // Expected failure-path logging must not flood the test output.
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
