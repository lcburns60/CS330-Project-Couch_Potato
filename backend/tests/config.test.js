import { beforeEach, afterEach, test, expect, vi } from 'vitest';

const env = { NODE_ENV: 'test', PORT: '5175', FRONTEND_URL: 'http://localhost:5173', BACKEND_URL: 'http://localhost:5175',
    JWT_SECRET: 'test-only', DB_HOST: 'localhost', DB_USER: 'test', DB_PASSWORD: 'test', DB_NAME: 'test', DB_PORT: '3306',
    TMDB_READ_ACCESS_TOKEN: 'test', WATCHMODE_API_KEY: 'test'};
beforeEach(() => {
    vi.resetModules();
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    // Ignore any real .env, including on a teammate's machine.
    vi.spyOn(process, 'loadEnvFile').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const load = async () => (await import('../config/env.js')).default;
const fileError = code => Object.assign(new Error('env error'), { code });

test('loads, trims and freezes the environment configuration', async () => {
    vi.stubEnv('DB_USER', ' test ');
    const config = await load();
    expect(config.port).toBe(5175);
    expect(config.database).toMatchObject({ user: 'test', port: 3306 });
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.database)).toBe(true);
    expect(process.loadEnvFile).toHaveBeenCalledOnce();
});
test('missing .env file is acceptable when environment variables exist', async () => {
    process.loadEnvFile.mockImplementation(() => { throw fileError('ENOENT'); });
    expect((await load()).nodeEnv).toBe('test');
});
test('other file errors are rethrown', async () => {
    const error = fileError('EACCES');
    process.loadEnvFile.mockImplementation(() => { throw error; });
    await expect(load()).rejects.toBe(error);
});
test.each(Object.keys(env))('missing required variable %s fails initialization', async key => {
    vi.stubEnv(key, undefined);
    await expect(load()).rejects.toThrow(`Missing required environment variable: ${key}`);
});
test.each(['', '   '])('blank required variable %j is rejected', async value => {
    vi.stubEnv('JWT_SECRET', value);
    await expect(load()).rejects.toThrow('Missing required environment variable: JWT_SECRET');
});
test.each(['0', '-1', '1.5', 'NaN', 'Infinity'])('invalid port %s', async port => {
    vi.stubEnv('PORT', port);
    await expect(load()).rejects.toThrow('PORT must be a positive integer');
});
test('invalid database port uses same validation', async () => {
    vi.stubEnv('DB_PORT', '0');
    await expect(load()).rejects.toThrow('DB_PORT must be a positive integer');
});
test('minimum positive port is accepted', async () => {
    vi.stubEnv('PORT', '1');
    expect((await load()).port).toBe(1);
});
// Test the cookie options returned by authCookieOptions() for different frontend/backend domain combinations. This indirectly tests the getDomain() function from tldts, which is used to determine whether the frontend and backend are on the same site.
test.each([
    ['http://localhost:5173', 'http://localhost:5175', false],
    ['https://app.example.com', 'https://api.example.com', false],
    ['https://app.example.com', 'https://api.example.org', true]
])('cookie domains %s and %s', async (frontend, backend, crossSite) => {
    vi.stubEnv('FRONTEND_URL', frontend);
    vi.stubEnv('BACKEND_URL', backend);
    const { authCookieOptions } = await import('../config/cookies.js');
    expect(authCookieOptions()).toEqual(crossSite ? { httpOnly: true, secure: true, sameSite: 'none', partitioned: true } : { httpOnly: true, secure: false, sameSite: 'lax' });
});
