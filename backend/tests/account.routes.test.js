import { test, expect, vi } from 'vitest';
import sharp from 'sharp';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
vi.mock('express-rate-limit', () => ({ default: () => (_req, _res, next) => next() }));
import { http, authenticated as auth, pool, connection as db, user, dbError, written } from './helpers/backend.js';

// Return a separate profile result after authentication or a locked update.
const profile = (bio = null, image = null) => [[{ bio, profile_image: image }]];
const jpeg = async (width = 8, height = 8) => sharp({ create: { width, height, channels: 3, background: 'white' } }).jpeg().toBuffer();
const url = buf => `data:image/jpeg;base64,${buf.toString('base64')}`;

test.each([
    ['get', '/account/profile'], ['patch', '/account/profile'], ['put', '/account/avatar'],
    ['delete', '/account/avatar'], ['patch', '/account/username'], ['patch', '/account/password'],
    ['delete', '/account/data'], ['delete', '/account']
])('%s %s requires authentication', async (method, path) => {
    expect((await http()[method](path)).status).toBe(401);
    expect(pool.execute).not.toHaveBeenCalled();
});

test.each([undefined, 'http://localhost:5173', 'http://localhost:5175', 'https://evil.example'])('mutation Origin %s', async origin => {
    db.execute.mockImplementation(async sql => sql.includes('FOR UPDATE') ? [[user]] : sql.includes('SELECT bio') ? profile('new') : written());
    const req = auth('patch', '/account/profile').send({ bio: 'new' });
    const res = await (origin ? req.set('Origin', origin) : req);
    expect(res.status).toBe(origin === 'https://evil.example' ? 403 : 200);
    expect(res.headers['cache-control']).toBe('no-store');
    if (res.status === 403) expect(pool.execute).not.toHaveBeenCalled();
});
test('read request is not subject to mutation Origin guard', async () => {
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce(profile());
    expect((await auth('get', '/account/profile').set('Origin', 'https://evil.example')).status).toBe(200);
});
test.each([['null fields', null, null], ['empty bio', '', null], ['populated', 'hello', Buffer.from('jpeg')]])('profile maps %s', async (_name, bio, image) => {
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce(profile(bio, image));
    const res = await auth('get', '/account/profile');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bio: bio ?? '', avatarDataUrl: image ? url(image) : null });
});
test('profile deleted after authentication', async () => {
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce([[]]);
    expect((await auth('get', '/account/profile')).status).toBe(401);
});
test.each([['missing', {}], ['non-string', { bio: 4 }], ['501', { bio: 'x'.repeat(501) }]])('rejects bio %s', async (_name, body) => {
    expect((await auth('patch', '/account/profile').send(body)).status).toBe(400);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
test.each([0, 1, 499, 500])('accepts bio length %i and commits', async n => {
    const bio = 'x'.repeat(n);
    db.execute.mockImplementation(async sql => sql.includes('FOR UPDATE') ? [[user]] : sql.includes('SELECT bio') ? profile(bio) : written());
    const res = await auth('patch', '/account/profile').send({ bio });
    expect(res.status).toBe(200);
    expect(res.body.bio).toBe(bio);
    expect(db.execute).toHaveBeenCalledWith('UPDATE users SET bio = ? WHERE id = ?', [bio, 7]);
    expect(db.commit).toHaveBeenCalledOnce();
});
test.each([['ER_DUP_ENTRY', 409], ['ER_DATA_TOO_LONG', 400], ['OTHER', 500]])('username database failure %s rolls back', async (code, status) => {
    db.execute.mockResolvedValueOnce([[user]]).mockRejectedValueOnce(dbError(code));
    expect((await auth('patch', '/account/username').send({ username: 'new' })).status).toBe(status);
    expect(db.rollback).toHaveBeenCalledOnce();
    expect(db.commit).not.toHaveBeenCalled();
    expect(db.release).toHaveBeenCalledOnce();
});
test.each([{}, { username: 9 }, { username: '   ' }])('rejects invalid username %j', async body => {
    expect((await auth('patch', '/account/username').send(body)).status).toBe(400);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
test('username update trims and returns only public fields', async () => {
    const res = await auth('patch', '/account/username').send({ username: ' new ' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: { id: 7, username: 'new', email: user.email } });
    expect(db.execute).toHaveBeenCalledWith('UPDATE users SET username = ? WHERE id = ?', ['new', 7]);
});
test('invalid avatar never starts a transaction', async () => {
    expect((await auth('put', '/account/avatar').send({ imageDataUrl: 'not an image' })).status).toBe(400);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
test('valid JPEG is decoded and stored as a buffer', async () => {
    db.execute.mockImplementation(async (sql, values) => {
        if (sql.includes('FOR UPDATE')) return [[user]];
        if (sql.includes('SELECT bio')) return profile('', db.execute.mock.calls.find(([q]) => q.includes('UPDATE users'))[1][0]);
        return written();
    });
    const res = await auth('put', '/account/avatar').send({ imageDataUrl: url(await jpeg()) });
    expect(res.status).toBe(200);
    const stored = db.execute.mock.calls.find(([sql]) => sql.includes('UPDATE users'))[1][0];
    expect(Buffer.isBuffer(stored)).toBe(true);
    expect((await sharp(stored).metadata()).format).toBe('jpeg');
    expect(res.body.avatarDataUrl).toBe(url(stored));
    expect(db.commit).toHaveBeenCalledOnce();
});
test('delete avatar sets only image to null', async () => {
    expect((await auth('delete', '/account/avatar')).status).toBe(200);
    expect(db.execute).toHaveBeenCalledWith('UPDATE users SET profile_image = NULL WHERE id = ?', [7]);
    expect(db.commit).toHaveBeenCalledOnce();
});
test.each([undefined, 4, 'x'.repeat(7), 'x'.repeat(73), 'é'.repeat(37)])('invalid new password %j', async newPassword => {
    expect((await auth('patch', '/account/password').send({ currentPassword: 'old-password', newPassword })).status).toBe(400);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
test.each([undefined, 4, '', 'wrong'])('invalid current password %j', async currentPassword => {
    expect((await auth('patch', '/account/password').send({ currentPassword, newPassword: 'new-password' })).status).toBe(401);
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(db.rollback).toHaveBeenCalledOnce();
});
test('rejects password reuse before writing', async () => {
    expect((await auth('patch', '/account/password').send({ currentPassword: 'old-password', newPassword: 'old-password' })).status).toBe(400);
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(db.rollback).toHaveBeenCalledOnce();
});
test.each([8, 72])('password change at %i-byte boundary invalidates previous version', async n => {
    const password = 'x'.repeat(n);
    const res = await auth('patch', '/account/password').send({ currentPassword: 'old-password', newPassword: password });
    expect(res.status).toBe(200);
    const [sql, values] = db.execute.mock.calls[1];
    expect(sql).toContain('session_version = session_version + 1');
    expect(await bcrypt.compare(password, values[0])).toBe(true);
    expect(jwt.verify(res.headers['set-cookie'][0].split(';')[0].slice(6), process.env.JWT_SECRET).sv).toBe(1);
});
test.each(['/account/data', '/account'])('successful deletion %s commits the intended set of changes', async path => {
    const res = await auth('delete', path).send({ password: 'old-password' });
    expect(res.status).toBe(200);
    const writes = db.execute.mock.calls.slice(1).map(([sql]) => sql);
    expect(writes.slice(0, 2)).toEqual(['DELETE FROM reviews WHERE user_id = ?', 'DELETE FROM user_media WHERE user_id = ?']);
    expect(writes[2]).toBe(path === '/account' ? 'DELETE FROM users WHERE id = ?' : "UPDATE users SET bio = '', profile_image = NULL WHERE id = ?");
    expect(Boolean(res.headers['set-cookie'])).toBe(path === '/account');
    expect(db.commit).toHaveBeenCalledOnce();
});
test.each([1, 2, 3])('deletion failure at write %i never commits', async index => {
    db.execute.mockResolvedValueOnce([[user]]);
    for (let i = 1; i < index; i++) db.execute.mockResolvedValueOnce(written());
    db.execute.mockRejectedValueOnce(new Error('write failed'));
    const res = await auth('delete', '/account').send({ password: 'old-password' });
    expect(res.status).toBe(500);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(db.rollback).toHaveBeenCalledOnce();
    expect(db.commit).not.toHaveBeenCalled();
});
