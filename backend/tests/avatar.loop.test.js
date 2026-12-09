import { beforeEach, test, expect, vi } from 'vitest';
// Mock Sharp only in this file to control all four compression attempts.
// account.test.js separately exercises real JPEG decoding with Sharp.
vi.mock('../config/database.js', () => ({ default: {} }));
vi.mock('sharp', () => ({ default: vi.fn() }));
import sharp from 'sharp';
import { validateAvatar } from '../services/avatar.js';

const MAX = 60 * 1024;
const valid = 'data:image/jpeg;base64,YWJj';
let image;
let buffer;
beforeEach(() => {
    vi.resetAllMocks();
    buffer = vi.fn().mockResolvedValue(Buffer.alloc(5));
    image = { metadata: vi.fn().mockResolvedValue({ format: 'jpeg', width: 256, height: 256 }),
        clone: vi.fn(), rotate: vi.fn(), jpeg: vi.fn(), toBuffer: buffer };
    image.clone.mockReturnValue(image);
    image.rotate.mockReturnValue(image);
    image.jpeg.mockReturnValue(image);
    sharp.mockReturnValue(image);
});
test.each([['undefined', undefined], ['null', null], ['number', 5], ['empty', ''], ['wrong MIME', 'data:image/png;base64,YWJj'], ['bad alphabet', 'data:image/jpeg;base64,!!!'], ['oversized', `data:image/jpeg;base64,${Buffer.alloc(MAX + 1).toString('base64')}`]])('skip compression for invalid input %s', async (_name, input) => {
    await expect(validateAvatar(input)).rejects.toMatchObject({ status: 400 });
    expect(sharp).not.toHaveBeenCalled();
});
test('noncanonical base64 is rejected before decoding', async () => {
    await expect(validateAvatar('data:image/jpeg;base64,YQ')).rejects.toMatchObject({ status: 400, message: 'Invalid image encoding or size' });
    expect(sharp).not.toHaveBeenCalled();
});
test.each([
    ['format', { format: 'png', width: 1, height: 1 }],
    ['missing width', { format: 'jpeg', height: 1 }], ['missing height', { format: 'jpeg', width: 1 }],
    ['zero width', { format: 'jpeg', width: 0, height: 1 }],
    ['wide', { format: 'jpeg', width: 257, height: 1 }], ['tall', { format: 'jpeg', width: 1, height: 257 }]
])('invalid metadata %s skips compression', async (_name, metadata) => {
    image.metadata.mockResolvedValueOnce(metadata);
    await expect(validateAvatar(valid)).rejects.toMatchObject({ status: 400 });
    expect(image.jpeg).not.toHaveBeenCalled();
});
// n=4 quality settings. Exercise 1, 2, n-1, n and all attempts failing.
// n+1 is impossible: the hard-coded array never contains a fifth quality.
test.each([1, 2, 3, 4])('compression succeeds on attempt %i (at exact byte cap)', async attempt => {
    for (let i = 1; i < attempt; i++) buffer.mockResolvedValueOnce(Buffer.alloc(MAX + 1));
    const result = Buffer.alloc(MAX);
    buffer.mockResolvedValueOnce(result);
    expect(await validateAvatar(valid)).toBe(result);
    expect(image.jpeg.mock.calls.map(([opts]) => opts.quality)).toEqual([85, 70, 55, 40].slice(0, attempt));
    expect(image.clone).toHaveBeenCalledTimes(attempt);
});
test('no quality meets cap: exactly four attempts, never a fifth', async () => {
    buffer.mockResolvedValue(Buffer.alloc(MAX + 1));
    await expect(validateAvatar(valid)).rejects.toMatchObject({ status: 400, message: 'Image could not be compressed to 60 KiB' });
    expect(image.jpeg).toHaveBeenCalledTimes(4);
});
test.each(['metadata', 'compression'])('decoder failure in %s maps to 400', async stage => {
    (stage === 'metadata' ? image.metadata : buffer).mockRejectedValueOnce(new Error('corrupt'));
    await expect(validateAvatar(valid)).rejects.toMatchObject({ status: 400 });
});
test.each([MAX - 1, MAX])('input byte length %i is allowed before decoding', async size => {
    const input = Buffer.alloc(size);
    await expect(validateAvatar(`data:image/jpeg;base64,${input.toString('base64')}`)).resolves.toBeInstanceOf(Buffer);
    expect(sharp.mock.calls[0][0]).toEqual(input);
});
