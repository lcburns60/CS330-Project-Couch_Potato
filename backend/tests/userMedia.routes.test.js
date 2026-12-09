import { test, expect } from 'vitest';
import { http, authenticated as auth, pool, connection as db, user, written } from './helpers/backend.js';

const media = { mediaType: 'movie', mediaId: 12 };
const invalidIds = ['abc', '-1', '1.5', '0', '4294967296', '9007199254740992'];
const base = '/user-media';

test.each([['get', '/recent'], ['post', '/recent'], ['get', '/lists/favorite'], ['get', '/membership/movie/1'], ['put', '/lists/favorite/movie/1'], ['delete', '/lists/favorite/movie/1']])('%s %s requires authentication', async (method, path) => {
    expect((await http()[method](base + path)).status).toBe(401);
});
test.each([0, 1, 2, 49, 50])('recent GET returns %i rows and requests newest 50', async n => {
    const rows = Array.from({ length: n }, (_, i) => ({ mediaType: 'movie', mediaId: i + 1 }));
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce([rows]);
    const res = await auth('get', base + '/recent');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(rows);
    expect(pool.execute.mock.calls[1][0]).toContain('LIMIT 50');
    expect(pool.execute.mock.calls[1][0]).toContain('ORDER BY updated_at DESC');
    expect(pool.execute.mock.calls[1][1]).toEqual([7]);
});
test('recent GET handles DB failure', async () => {
    pool.execute.mockResolvedValueOnce([[user]]).mockRejectedValueOnce(new Error('db error'));
    expect((await auth('get', base + '/recent')).status).toBe(500);
});
test.each([{}, { ...media, mediaType: 'person' }, ...invalidIds.map(mediaId => ({ ...media, mediaId }))])('recent rejects invalid media %j', async body => {
    expect((await auth('post', base + '/recent').send(body)).status).toBe(400);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
// 50 is a SQL history cap, not a JavaScript loop. Test the count immediately
// below, at and above the cap, plus a larger excess.
test.each([1, 2, 49, 50, 51, 55])('recent history count %i trims only excess', async total => {
    db.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce(written()).mockResolvedValueOnce([[{ total }]]);
    const res = await auth('post', base + '/recent').send(media);
    expect(res.status).toBe(200);
    expect(db.execute.mock.calls[1][0]).toContain('ON DUPLICATE KEY UPDATE');
    expect(db.execute.mock.calls[1][1]).toEqual([7, 'movie', 12]);
    expect(db.execute).toHaveBeenCalledTimes(total > 50 ? 4 : 3);
    if (total > 50) {
        expect(db.execute.mock.calls[3][0]).toContain(`LIMIT ${total - 50}`);
        expect(db.execute.mock.calls[3][0]).toContain('ORDER BY updated_at ASC');
        expect(db.execute.mock.calls[3][1]).toEqual([7]);
    }
    expect(db.commit).toHaveBeenCalledOnce();
    expect(db.release).toHaveBeenCalledOnce();
});
test.each([1, 4294967295])('recent accepts ID boundary %i', async mediaId => {
    db.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce(written()).mockResolvedValueOnce([[{ total: 1 }]]);
    expect((await auth('post', base + '/recent').send({ mediaType: 'tv', mediaId })).status).toBe(200);
    expect(db.execute.mock.calls[1][1]).toEqual([7, 'tv', mediaId]);
});
test.each([['deleted', []], ['stale', [{ ...user, session_version: 1 }]]])('recent detects %s user after lock', async (_name, rows) => {
    db.execute.mockResolvedValueOnce([rows]);
    expect((await auth('post', base + '/recent').send(media)).status).toBe(401);
    expect(db.rollback).toHaveBeenCalledOnce();
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(db.release).toHaveBeenCalledOnce();
});
test('recent acquisition error does not attempt cleanup', async () => {
    pool.getConnection.mockRejectedValueOnce(new Error('unavailable'));
    expect((await auth('post', base + '/recent').send(media)).status).toBe(500);
    expect(db.rollback).not.toHaveBeenCalled();
    expect(db.release).not.toHaveBeenCalled();
});
test.each(['beginTransaction', 'execute', 'commit', 'trim'])('recent %s failure rolls back', async stage => {
    if (stage === 'trim') db.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce(written()).mockResolvedValueOnce([[{ total: 51 }]]).mockRejectedValueOnce(new Error('trim'));
    else if (stage === 'commit') {
        db.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce(written()).mockResolvedValueOnce([[{ total: 2 }]]);
        db.commit.mockRejectedValueOnce(new Error(stage));
    } else db[stage].mockRejectedValueOnce(new Error(stage));
    expect((await auth('post', base + '/recent').send(media)).status).toBe(500);
    expect(db.rollback).toHaveBeenCalledOnce();
    expect(db.release).toHaveBeenCalledOnce();
});
test.each(['favorite', 'watchlist'])('GET list %s is scoped to user', async list => {
    const rows = [{ mediaType: 'movie', mediaId: 1 }];
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce([rows]);
    const res = await auth('get', `${base}/lists/${list}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(rows);
    expect(pool.execute.mock.calls[1][1]).toEqual([7, list]);
});
test('invalid list name is rejected', async () => {
    expect((await auth('get', base + '/lists/recent')).status).toBe(400);
    expect(pool.execute).toHaveBeenCalledTimes(1);
});
test.each([
    ['empty', [], false, false], ['favorite', ['favorite'], true, false], ['watchlist', ['watchlist'], false, true],
    ['both', ['favorite', 'watchlist'], true, true], ['reverse order', ['watchlist', 'favorite'], true, true], ['unknown', ['unknown'], false, false]
])('membership loop: %s', async (_name, lists, favorite, watchlist) => {
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce([lists.map(list_type => ({ list_type }))]);
    const res = await auth('get', base + '/membership/movie/12');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ favorite, watchlist });
    expect(pool.execute.mock.calls[1][1]).toEqual([7, 'movie', 12]);
});
test.each(['person/1', ...invalidIds.map(id => `movie/${id}`)])('invalid saved media %s rejected by all three endpoints', async suffix => {
    for (const [method, path] of [['get', `/membership/${suffix}`], ['put', `/lists/favorite/${suffix}`], ['delete', `/lists/favorite/${suffix}`]]) {
        expect((await auth(method, base + path)).status).toBe(400);
    }
    expect(pool.getConnection).not.toHaveBeenCalled();
    expect(pool.execute).toHaveBeenCalledTimes(3); // authentication only
});
test.each(['put', 'delete'])('%s invalid list rejects even with valid media', async method => {
    expect((await auth(method, base + '/lists/recent/movie/1')).status).toBe(400);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
test.each([['favorite', 1], ['watchlist', 4294967295]])('save %s at ID %i uses parameterized upsert', async (list, id) => {
    const res = await auth('put', `${base}/lists/${list}/tv/${id}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ saved: true });
    expect(db.execute.mock.calls[1][0]).toContain('ON DUPLICATE KEY UPDATE');
    expect(db.execute.mock.calls[1][1]).toEqual([7, 'tv', id, list]);
    expect(db.commit).toHaveBeenCalledOnce();
});
test.each([0, 1])('remove is idempotent when affectedRows=%i', async affectedRows => {
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce([{ affectedRows }]);
    const res = await auth('delete', base + '/lists/favorite/movie/1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ saved: false });
    expect(pool.execute.mock.calls[1][1]).toEqual([7, 'movie', 1, 'favorite']);
});
test.each([['get', '/lists/favorite'], ['get', '/membership/movie/1'], ['delete', '/lists/favorite/movie/1']])('%s %s database failure', async (method, path) => {
    pool.execute.mockResolvedValueOnce([[user]]).mockRejectedValueOnce(new Error('db failure'));
    expect((await auth(method, base + path)).status).toBe(500);
});
test('save refuses removed account after lock', async () => {
    db.execute.mockResolvedValueOnce([[]]);
    expect((await auth('put', base + '/lists/favorite/movie/1')).status).toBe(401);
    expect(db.commit).not.toHaveBeenCalled();
});
test('save error rolls back', async () => {
    db.execute.mockResolvedValueOnce([[user]]).mockRejectedValueOnce(new Error('db failure'));
    expect((await auth('put', base + '/lists/favorite/movie/1')).status).toBe(500);
    expect(db.rollback).toHaveBeenCalledOnce();
});
