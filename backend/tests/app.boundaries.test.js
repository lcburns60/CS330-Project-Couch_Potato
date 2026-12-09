import { test, expect } from 'vitest';
import { http, pool } from './helpers/backend.js';

// CORS is browser enforcement: an unapproved Origin does not itself imply 403.
test.each([
    ['http://localhost:5173', 'http://localhost:5173'],
    ['https://untrusted.example', undefined],
    [undefined, undefined]
])

('CORS allowlist for origin %s', async (origin, allowed) => {
    const req = http().get('/health');
    const res = await (origin ? req.set('Origin', origin) : req);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(allowed);
    if (allowed) expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(pool.execute).not.toHaveBeenCalled();
});

test('allowed browser preflight advertises credentials and requested method', async () => {
    const res = await http().options('/account/profile').set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'PATCH').set('Access-Control-Request-Headers', 'content-type');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-allow-methods']).toContain('PATCH');
});

test.each([102399, 102400, 102401])('JSON body size boundary: %i bytes (default limit 100 KiB)', async size => {
    const body = JSON.stringify({ x: 'a'.repeat(size - 8) });
    expect(Buffer.byteLength(body)).toBe(size);
    const res = await http().post('/nonexistent').set('Content-Type', 'application/json').send(body);
    expect(res.status).toBe(size > 102400 ? 413 : 404);
});
