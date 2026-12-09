import { test, expect } from 'vitest';
import { http, pool } from './helpers/backend.js';

// Exercise the real shared login/register limiter at n-1, n, n+1 (n=20).
// Empty bodies avoid bcrypt and database work. This file runs in isolation.
test('first 20 authentication attempts are allowed; attempt 21 is rate limited', async () => {
    for (let i = 1; i <= 20; i++) {
        const res = await http().post(i % 2 ? '/auth/login' : '/auth/register').send({});
        expect(res.status, `attempt ${i}`).toBe(400);
    }
    const blocked = await http().post('/auth/login').send({});
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(pool.execute).not.toHaveBeenCalled();
});

// Account mutations that verify a password share another 20-attempt counter.
// The authentication limiter above does not consume this counter.
test('password-change limiter rejects attempt 21', async () => {
    const { authenticated } = await import('./helpers/backend.js');
    for (let i = 1; i <= 20; i++) {
        const res = await authenticated('patch', '/account/password').send({});
        expect(res.status, `attempt ${i}`).toBe(400);
    }
    const blocked = await authenticated('patch', '/account/password').send({});
    expect(blocked.status).toBe(429);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
