import { test } from 'vitest';
import assert from 'node:assert/strict';
import { activeQuickCategory, appendUnique, filtersForRequest, hasFilters, mergeOptions, normalizeFilters, quickFilters, validateDraft } from '../src/utils/discoveryState.mjs';

const now = new Date('2026-12-06T12:00:00Z');

test('TV preset changes to Movies when manual media selection changes', () => {
    const tv = quickFilters('TV', now);
    assert.equal(activeQuickCategory(tv, now), 'TV');
    assert.equal(activeQuickCategory({ ...tv, mediaTypes: ['movie'] }, now), 'Movies');
});
test('default settings match no preset, independent of array order', () => {
    assert.equal(hasFilters({ mediaTypes: ['tv', 'movie'], region: 'US', sort: 'auto', genreIds: [] }), false);
    assert.equal(activeQuickCategory({}, now), null);
});
test('custom filters do not leave a misleading preset active', () => {
    assert.equal(activeQuickCategory({ ...quickFilters('Comedy'), minRating: 7 }), null);
    assert.equal(activeQuickCategory({ mediaTypes: ['tv', 'movie'], genreIds: [35] }), 'Comedy');
});
test('all five quick presets round-trip through the same filter state', () => {
    for (const category of ['Movies', 'TV', 'Comedy', 'Horror', 'New & Popular']) {
        assert.equal(activeQuickCategory(quickFilters(category, now), now), category);
    }
});
test('search text is trimmed and independent of presets', () => {
    assert.deepEqual(filtersForRequest(quickFilters('Movies'), '  Batman  '), { mediaTypes: ['movie'], query: 'Batman' });
});
test('empty draft values are stripped but explicit zero is preserved', () => {
    assert.deepEqual(normalizeFilters({ fromDate: '', minRating: '0', minVotes: '', offerTypes: [] }), { minRating: 0 });
});
test('invalid draft combinations cannot be applied', () => {
    assert.ok(validateDraft({ mediaTypes: [] }));
    assert.ok(validateDraft({ mediaTypes: ['person'] }));
    assert.ok(validateDraft({ mediaTypes: ['person'], genreIds: [35] }, 'actor'));
    assert.ok(validateDraft({ fromDate: '2025-01-01', toDate: '2020-01-01' }));
    assert.ok(validateDraft({ minVotes: 1.5 }));
    assert.equal(validateDraft({ mediaTypes: ['person'] }, 'actor'), '');
});
test('provider options merge by ID but retain media type support', () => {
    const entry = { provider_id: 8, provider_name: 'Netflix', logo_path: '/logo' };
    const options = { movie: { providers: [entry] }, tv: { providers: [entry] } };
    assert.deepEqual(mergeOptions(options, 'providers', 'provider_id', 'provider_name'), [{ id: 8, label: 'Netflix', logo: '/logo', types: ['movie', 'tv'] }]);
});
test('pagination deduplicates within type without discarding overlapping IDs', () => {
    const movie = { media_type: 'movie', id: 1 }, tv = { media_type: 'tv', id: 1 };
    assert.deepEqual(appendUnique([movie], [movie, tv, tv]), [movie, tv]);
});

test('new settings survive normalization, strip legacy region and send keyword IDs only', () => {
    const saved = normalizeFilters({ region: 'GB', keywords: [{ id: 4, name: 'space' }, { id: 2, name: 'time travel' }], minRuntime: '30', maxRuntime: '90', maxRating: '8', certification: 'movie:PG', mediaTypes: ['movie'] });
    assert.equal(saved.region, undefined);
    assert.deepEqual(saved.keywords.map(k => k.name), ['time travel', 'space']);
    assert.deepEqual(filtersForRequest(saved), { mediaTypes: ['movie'], certification: 'movie:PG', maxRating: 8, minRuntime: 30, maxRuntime: 90, keywordIds: [2, 4], query: '' });
    assert.equal(activeQuickCategory(saved), null);
});
test('new ranges and people-only combinations are validated', () => {
    assert.ok(validateDraft({ minRuntime: '60', maxRuntime: '30' }));
    assert.ok(validateDraft({ minRating: '8', maxRating: '2' }));
    assert.ok(validateDraft({ maxRuntime: '0' }));
    assert.ok(validateDraft({ mediaTypes: ['person'], keywords: [{ id: 1, name: 'space' }] }, 'bob'));
    assert.ok(validateDraft({ mediaTypes: ['tv'], certification: 'movie:PG' }));
    assert.equal(validateDraft({ minRuntime: '60', maxRuntime: '90', maxRating: '7' }), '');
});
