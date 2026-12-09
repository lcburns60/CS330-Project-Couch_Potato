import { describe, test, expect, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
// Isolate route decisions from the independent rate-limit counter. The real
// limiter is exercised in rate-limit.test.js, without this mock.
vi.mock('express-rate-limit', () => ({ default: () => (_req, _res, next) => next() }));
import { http, pool, user, dbError, token, authenticated } from './helpers/backend.js';

const registration = { email: 'person@example.com', username: 'person', password: 'password' };
const login = { username: 'tester', password: 'old-password' };

describe('POST /auth/register — independent validation decisions', () => {
    // Each row makes one operand of a short-circuit condition fail, while
    // earlier operands pass. Password byte limits differ from character limits.
    test.each([
        ['missing body', null], ['email type', { ...registration, email: 7 }],
        ['username type', { ...registration, username: null }], ['password type', { ...registration, password: [] }],
        ['blank email', { ...registration, email: ' ' }], ['blank username', { ...registration, username: ' ' }],
        ['empty password', { ...registration, password: '' }], ['invalid email', { ...registration, email: 'a@b' }],
        ['7 characters', { ...registration, password: 'x'.repeat(7) }],
        ['73 bytes', { ...registration, password: 'x'.repeat(73) }],
        ['multibyte overflow', { ...registration, password: 'é'.repeat(37) }]
    ])('rejects %s without writing to the database', async (_name, body) => {
        const req = http().post('/auth/register');
        const res = await (body === null ? req : req.send(body));
        expect(res.status).toBe(400);
        expect(pool.execute).not.toHaveBeenCalled();
    });
    test.each([8, 71, 72])('accepts %i bytes, trims identity fields and hashes password', async n => {
        const password = 'x'.repeat(n);
        const res = await http().post('/auth/register').send({ email: ' person@example.com ', username: ' person ', password });
        expect(res.status).toBe(201);
        const [sql, values] = pool.execute.mock.calls[0];
        expect(sql).toContain('VALUES (?, ?, ?)');
        expect(values.slice(0, 2)).toEqual(['person', 'person@example.com']);
        expect(values[2]).not.toBe(password);
        expect(await bcrypt.compare(password, values[2])).toBe(true);
        expect(res.body).not.toHaveProperty('password_hash');
    });
    test.each([['ER_DUP_ENTRY', 409], ['OTHER', 500]])('maps database %s to %i', async (code, status) => {
        pool.execute.mockRejectedValueOnce(dbError(code));
        expect((await http().post('/auth/register').send(registration)).status).toBe(status);
    });
});

describe('POST /auth/login and session lifecycle', () => {
    test.each([null, { ...login, username: 4 }, { ...login, password: {} }, { ...login, username: ' ' }, { ...login, password: '' }])('rejects invalid input %j', async body => {
        const req = http().post('/auth/login');
        expect((await (body === null ? req : req.send(body))).status).toBe(400);
        expect(pool.execute).not.toHaveBeenCalled();
    });
    test('unknown user and wrong password give the same response', async () => {
        pool.execute.mockResolvedValueOnce([[]]);
        const missing = await http().post('/auth/login').send(login);
        const wrong = await http().post('/auth/login').send({ ...login, password: 'wrong' });
        expect(missing.status).toBe(401);
        expect(wrong.status).toBe(401);
        expect(wrong.body).toEqual(missing.body);
        expect(wrong.headers['set-cookie']).toBeUndefined();
    });
    test('valid login issues an HTTP-only signed token, not a body token', async () => {
        const res = await http().post('/auth/login').send({ ...login, username: ' tester ' });
        expect(res.status).toBe(200);
        expect(pool.execute.mock.calls[0][1]).toEqual(['tester']);
        expect(res.body).toEqual({ message: 'Login successful' });
        const cookie = res.headers['set-cookie'][0];
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/SameSite=Lax/i);
        expect(jwt.verify(cookie.split(';')[0].slice(6), process.env.JWT_SECRET)).toMatchObject({ id: user.id, sv: 0 });
    });
    test('database exception returns a generic failure without a cookie', async () => {
        pool.execute.mockRejectedValueOnce(new Error('private database details'));
        const res = await http().post('/auth/login').send(login);
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: 'Failed to login' });
        expect(res.headers['set-cookie']).toBeUndefined();
    });
    test('logout expires the same HTTP-only cookie', async () => {
        const res = await http().post('/auth/logout');
        expect(res.status).toBe(200);
        expect(res.headers['set-cookie'][0]).toMatch(/^token=;/);
        expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
        expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Lax/i);
        expect(res.headers['set-cookie'][0]).toMatch(/Expires=Thu, 01 Jan 1970/i);
    });
});

describe('authMiddleware — token and database decisions', () => {
    test.each([
        ['no cookie', undefined], ['empty token', ''], ['malformed', 'broken'],
        ['wrong signing key', jwt.sign({ id: 7, sv: 0 }, 'wrong-key')],
        ['expired', token({ id: 7, sv: 0 }, { expiresIn: -1 })],
        ['wrong algorithm', token({ id: 7, sv: 0 }, { algorithm: 'HS384' })],
        ['no session version', token({ id: 7 })], ['non-integer version', token({ id: 7, sv: 0.5 })],
        ['missing user ID', token({ sv: 0 })], ['string version', token({ id: 7, sv: '0' })]
    ])('rejects %s before querying the database', async (_name, value) => {
        const req = http().get('/auth/test');
        const res = await (value === undefined ? req : req.set('Cookie', `token=${value}`));
        expect(res.status).toBe(401);
        expect(pool.execute).not.toHaveBeenCalled();
    });
    test.each([['missing', []], ['stale', [{ ...user, session_version: 1 }]]])('rejects %s database session', async (_name, rows) => {
        pool.execute.mockResolvedValueOnce([rows]);
        expect((await authenticated('get', '/auth/test')).status).toBe(401);
    });
    test('valid session returns only public fields and prevents caching', async () => {
        const res = await authenticated('get', '/auth/test');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true, user: { id: 7, username: 'tester', email: 'test@example.com' } });
        expect(res.headers['cache-control']).toBe('no-store');
        expect(pool.execute.mock.calls[0][1]).toEqual([7]);
    });
    test('database error is forwarded to app error handler', async () => {
        pool.execute.mockRejectedValueOnce(new Error('private details'));
        const res = await authenticated('get', '/auth/test');
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: 'Internal server error' });
    });
});
