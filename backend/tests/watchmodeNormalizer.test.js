import { test, expect } from 'vitest';
import { normalizeWatchmodeSource as normalize } from '../services/watchmodeSourceNormalizer.js';
const valid = { source_id: 5, type: 'RENT', region: 'us', name: 'Provider', format: 'HD' };

test.each([undefined, null, false, 2, 'record'])('rejects non-object source %s', source => {
    expect(() => normalize(source)).toThrow('Invalid Watchmode source record');
});
test.each([undefined, 0, -1, 1.5, 'bad', Number.MAX_SAFE_INTEGER + 1])('rejects invalid source ID %s', id => {
    expect(() => normalize({ ...valid, source_id: id })).toThrow('Bad Watchmode source_id');
});
test.each(['bad', undefined, ''])('rejects unsupported offer type %s', type => {
    expect(() => normalize({ ...valid, type })).toThrow('Unknown Watchmode offer type');
});
test.each(['USA', 'U1', '', undefined])('rejects invalid region %s', region => {
    expect(() => normalize({ ...valid, region })).toThrow('Invalid Watchmode region');
});
test.each(['sub', 'rent', 'buy', 'free', 'tve', 'ads'])('accepts offer type %s', type => {
    expect(normalize({ ...valid, type: type.toUpperCase() }).type).toBe(type);
});
// Unknown price and a genuine zero-dollar offer must remain distinguishable.
test.each([
    [undefined, null], [null, null], [0, '0.00'], [0.01, '0.01'], [12.3, '12.30'],
    [' $4.99 ', '4.99'], ['5', '5.00'], ['4.1', '4.10'], ['unknown', null], ['4.123', null],
    ['-1', null], ['1e2', null], [NaN, null], [Infinity, null], [99999999.99, '99999999.99']
])('normalizes price %s to %s', (price, expected) => {
    const output = normalize({ ...valid, price });
    expect(output.price).toBe(expected);
    expect(output.currency).toBe(expected === null ? null : 'USD');
    expect(output.rawPrice).toBe(price == null ? null : String(price));
});
test.each([-0.01, 100000000, '100000000'])('out of range numeric price %s throws', price => {
    expect(() => normalize({ ...valid, price })).toThrow('Out-of-range Watchmode price');
});
test.each([undefined, null, -1, 1.5, '3', Number.MAX_SAFE_INTEGER + 1, 0, 1, Number.MAX_SAFE_INTEGER])('optional counts %s', count => {
    const expected = Number.isSafeInteger(count) && count >= 0 ? count : null;
    const output = normalize({ ...valid, seasons: count, episodes: count });
    expect(output.seasons).toBe(expected);
    expect(output.episodes).toBe(expected);
});
test.each([undefined, null, 5, 'javascript:alert(1)', 'ftp://example.test', 'http://example.test', 'HTTPS://example.test'])('URL scheme validation %s', web_url => {
    expect(normalize({ ...valid, web_url }).webUrl).toBe(typeof web_url === 'string' && /^https?:\/\//i.test(web_url) ? web_url : null);
});
test('missing fields and long values: defaults, truncation, preservation of raw data', () => {
    const defaults = normalize({ source_id: '1', type: 'SUB', region: 'us' });
    expect(defaults).toMatchObject({ wmSourceId: 1, sourceName: 'Unknown', type: 'sub', region: 'US', format: null });
    const record = { ...valid, name: 'n'.repeat(201), format: 'f'.repeat(101), price: 'p'.repeat(101) };
    const output = normalize(record);
    expect(output.sourceName).toHaveLength(200);
    expect(output.format).toHaveLength(100);
    expect(output.rawPrice).toHaveLength(100);
    expect(JSON.parse(output.rawSource)).toEqual(record);
});
