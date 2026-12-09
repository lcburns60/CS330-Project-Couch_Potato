import { test, expect, vi } from 'vitest';
import { pool, connection as db, user } from './helpers/backend.js';
import { withAccountTransaction, AccountError } from '../services/accountTransaction.js';

// Isolate each transaction failure stage; verify rollback, propagation and release.
test('successful transaction returns callback result and locks the user first', async () => {
    const work = vi.fn().mockResolvedValue('result');
    expect(await withAccountTransaction(user, work)).toBe('result');
    expect(db.execute.mock.calls[0][0]).toContain('FOR UPDATE');
    expect(db.execute.mock.calls[0][1]).toEqual([user.id]);
    expect(work).toHaveBeenCalledWith(db, user);
    expect(db.commit).toHaveBeenCalledOnce();
    expect(db.rollback).not.toHaveBeenCalled();
    expect(db.release).toHaveBeenCalledOnce();
});
test.each([['deleted', []], ['stale', [{ ...user, session_version: 1 }]]])('%s account prevents callback execution', async (_name, rows) => {
    db.execute.mockResolvedValueOnce([rows]);
    const work = vi.fn();
    await expect(withAccountTransaction(user, work)).rejects.toMatchObject({ status: 401 });
    expect(work).not.toHaveBeenCalled();
    expect(db.rollback).toHaveBeenCalledOnce();
    expect(db.release).toHaveBeenCalledOnce();
});
test.each(['beginTransaction', 'execute', 'commit', 'work'])('failure in %s rolls back and releases', async stage => {
    const err = new Error(stage);
    const work = vi.fn().mockResolvedValue('ok');
    (stage === 'work' ? work : db[stage]).mockRejectedValueOnce(err);
    await expect(withAccountTransaction(user, work)).rejects.toBe(err);
    expect(db.rollback).toHaveBeenCalledOnce();
    expect(db.release).toHaveBeenCalledOnce();
    if (stage !== 'commit') expect(db.commit).not.toHaveBeenCalled();
});
test('connection acquisition failure has no connection to clean up', async () => {
    const err = new Error('no connection');
    pool.getConnection.mockRejectedValueOnce(err);
    await expect(withAccountTransaction(user, vi.fn())).rejects.toBe(err);
    expect(db.rollback).not.toHaveBeenCalled();
    expect(db.release).not.toHaveBeenCalled();
});
test('rollback failure preserves the original error and still releases', async () => {
    const err = new AccountError(400, 'original');
    db.rollback.mockRejectedValueOnce(new Error('rollback failure'));
    await expect(withAccountTransaction(user, vi.fn().mockRejectedValueOnce(err))).rejects.toBe(err);
    expect(db.release).toHaveBeenCalledOnce();
});
