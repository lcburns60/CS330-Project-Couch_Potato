import { beforeEach, afterEach, test, expect, vi } from 'vitest';
const { createPool, getConnection, release, config } = vi.hoisted(() => ({
    createPool: vi.fn(), getConnection: vi.fn(), release: vi.fn(),
    config: { nodeEnv: 'test', database: { host: 'fake', user: 'test', password: 'test', name: 'test', port: 3306 } }
}));
vi.mock('mysql2/promise', () => ({ default: { createPool } }));
vi.mock('../config/env.js', () => ({ default: config }));

beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    config.nodeEnv = 'test';
    createPool.mockReturnValue({ getConnection });
    getConnection.mockResolvedValue({ release });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
const load = () => import('../config/database.js');
test('test environment constructs encrypted pool but does not open a connection', async () => {
    await load();
    expect(createPool).toHaveBeenCalledWith({ host: 'fake', user: 'test', password: 'test', database: 'test', port: 3306,
        waitForConnections: true, connectionLimit: 10, queueLimit: 0, ssl: { rejectUnauthorized: true } });
    expect(getConnection).not.toHaveBeenCalled();
});
test('production startup checks connection and releases it', async () => {
    config.nodeEnv = 'production';
    await load();
    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
    expect(getConnection).toHaveBeenCalledOnce();
});
test('startup connection failure is logged without releasing a nonexistent connection', async () => {
    config.nodeEnv = 'production';
    getConnection.mockRejectedValueOnce(new Error('offline'));
    await load();
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith('MySQL connection failed on startup:', 'offline'));
    expect(release).not.toHaveBeenCalled();
});
