import { test, expect } from 'vitest';
import { http, authenticated as auth, pool, connection as db, user } from './helpers/backend.js';

const review = { mediaType: 'movie', mediaId: 550, mediaTitle: ' Movie ', title: ' Good ', rating: 4, text: ' Nice ' };
const row = { id: 2, name: 'tester', title: 'Good', rating: 4, text: 'Nice', created_at: '2026-01-05T12:00:00Z' };

test.each(['', '?mediaType=person&mediaId=1', '?mediaType=movie', '?mediaType=tv&mediaId=-1', '?mediaType=tv&mediaId=1.5'])('invalid public review query %s', async query => {
    expect((await http().get('/reviews' + query)).status).toBe(400);
    expect(pool.execute).not.toHaveBeenCalled();
});
// The map has no explicit maximum: test zero, one, two and typical iterations.
test.each([0, 1, 2, 12])('public review mapping for %i rows', async n => {
    const rows = Array.from({ length: n }, (_, i) => ({ ...row, id: i + 1 }));
    pool.execute.mockResolvedValueOnce([rows]);
    const res = await http().get('/reviews?mediaType=movie&mediaId=550');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(rows.map(({ created_at, ...r }) => ({ ...r, date: new Date(created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) })));
    expect(pool.execute.mock.calls[0][1]).toEqual(['movie', 550]);
});
test('public review database error', async () => {
    pool.execute.mockRejectedValueOnce(new Error('db failure'));
    expect((await http().get('/reviews?mediaType=tv&mediaId=1')).status).toBe(500);
});
test.each([['post', '/reviews'], ['get', '/reviews/mine'], ['delete', '/reviews/1']])('%s %s requires login', async (method, path) => {
    expect((await http()[method](path)).status).toBe(401);
});
test.each([
    ['missing', {}], ['media type', { ...review, mediaType: 'person' }], ['id', { ...review, mediaId: 'abc' }],
    ['title type', { ...review, title: 1 }], ['blank title', { ...review, title: '  ' }], ['151 title characters', { ...review, title: 'x'.repeat(151) }],
    ['text type', { ...review, text: 4 }], ['blank text', { ...review, text: ' ' }],
    ['fractional rating', { ...review, rating: 1.5 }], ['rating zero', { ...review, rating: 0 }], ['rating six', { ...review, rating: 6 }]
])('rejects %s before transaction', async (_name, body) => {
    expect((await auth('post', '/reviews').send(body)).status).toBe(400);
    expect(pool.getConnection).not.toHaveBeenCalled();
});
test.each([[1, 1, ' Movie ', 'Movie'], [5, 150, 'x'.repeat(256), 'x'.repeat(255)], [4, 149, undefined, null]])('rating %i, title length %i and optional media title', async (rating, length, mediaTitle, expectedMedia) => {
    const res = await auth('post', '/reviews').send({ ...review, rating, title: ` ${'t'.repeat(length)} `, mediaTitle });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 42, message: 'Review posted' });
    expect(db.execute.mock.calls[1][1]).toEqual([7, 'movie', 550, expectedMedia, 't'.repeat(length), rating, 'Nice']);
    expect(db.commit).toHaveBeenCalledOnce();
});
test('review insert refuses a deleted account', async () => {
    db.execute.mockResolvedValueOnce([[]]);
    expect((await auth('post', '/reviews').send(review)).status).toBe(401);
    expect(db.commit).not.toHaveBeenCalled();
});
test('review insert error rolls back', async () => {
    db.execute.mockResolvedValueOnce([[user]]).mockRejectedValueOnce(new Error('db failure'));
    expect((await auth('post', '/reviews').send(review)).status).toBe(500);
    expect(db.rollback).toHaveBeenCalledOnce();
});
test.each([0, 1, 2, 10])('mine maps %i rows, including missing media title fallback', async n => {
    const rows = Array.from({ length: n }, (_, i) => ({ id: i + 1, media_type: 'tv', media_id: 4, media_title: i % 2 ? '' : 'Show', title: 'Great', rating: 5, body: 'Text' }));
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce([rows]);
    const res = await auth('get', '/reviews/mine');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(rows.map(r => ({ id: r.id, show: r.media_title || 'tv 4', mediaType: 'tv', mediaId: 4, title: 'Great', rating: 5, text: 'Text' })));
    expect(pool.execute.mock.calls[1][1]).toEqual([7]);
});
test('mine database failure', async () => {
    pool.execute.mockResolvedValueOnce([[user]]).mockRejectedValueOnce(new Error('db failure'));
    expect((await auth('get', '/reviews/mine')).status).toBe(500);
});
test('delete rejects nonnumeric ID', async () => {
    expect((await auth('delete', '/reviews/abc')).status).toBe(400);
    expect(pool.execute).toHaveBeenCalledTimes(1);
});
test.each([[0, 404], [1, 200]])('delete affected rows %i maps to %i and restricts owner', async (affectedRows, status) => {
    pool.execute.mockResolvedValueOnce([[user]]).mockResolvedValueOnce([{ affectedRows }]);
    expect((await auth('delete', '/reviews/15')).status).toBe(status);
    expect(pool.execute.mock.calls[1]).toEqual(['DELETE FROM reviews WHERE id = ? AND user_id = ?', [15, 7]]);
});
test('delete database failure', async () => {
    pool.execute.mockResolvedValueOnce([[user]]).mockRejectedValueOnce(new Error('db failure'));
    expect((await auth('delete', '/reviews/1')).status).toBe(500);
});
