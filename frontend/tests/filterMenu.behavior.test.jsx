// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import FilterMenu from '../src/components/FilterMenu.jsx';
import { getFilterOptions, getMenuMetadata, searchKeywords } from '../src/api/mediaFilter.js';
import { controlledRequest, respond, fail } from './helpers/componentRequests.js';
// Mock only the API boundary. The real FilterMenu, CheckOptions,
// KeywordPicker, mergeOptions and validateDraft are all exercised together.
vi.mock('../src/api/mediaFilter.js', () => ({
    getFilterOptions: vi.fn(), getMenuMetadata: vi.fn(), searchKeywords: vi.fn()
}));
const options = {
    movie: { genres: [{ id: 1, name: 'Action' }, { id: 2, name: 'Comedy' }],
        providers: [{ provider_id: 10, provider_name: 'Cinema' }] },
    tv: { genres: [{ id: 2, name: 'Comedy' }, { id: 3, name: 'News' }],
        providers: [{ provider_id: 10, provider_name: 'Cinema' }, { provider_id: 11, provider_name: 'TV Plus' }] }
};
const metadata = {
    languages: [{ id: 'en', label: 'English' }, { id: 'fr', label: 'French' }],
    certifications: {
        movie: [{ certification: 'R', order: 2 }, { certification: 'PG', order: 1 }, { certification: 'not valid', order: 0 }],
        tv: [{ certification: 'TV-14', order: 1 }]
    }
};
const group = name => within(screen.getByRole('group', { name }));
const change = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const click = name => fireEvent.click(screen.getByRole('button', { name }));
const apply = () => click('Apply');
function mount(props = {}) {
    const onApply = vi.fn(), onCancel = vi.fn();
    const view = render(<FilterMenu filters={{}} query="" showSearch onApply={onApply} onCancel={onCancel} {...props}/>);
    return { ...view, onApply, onCancel };
}
async function ready() {
    // Wait for both independent API effects. No sleeps or real network calls.
    await screen.findByRole('checkbox', { name: 'Action (movies)' });
    await screen.findByRole('option', { name: 'French' });
}
function lookup(text, enter = false) {
    change('Find a keyword', text);
    if (enter)
        fireEvent.keyDown(screen.getByLabelText('Find a keyword'), { key: 'Enter' });
    else
        click('Find keywords');
}
beforeEach(() => {
    vi.resetAllMocks();
    getFilterOptions.mockResolvedValue(options);
    getMenuMetadata.mockResolvedValue(metadata);
    searchKeywords.mockResolvedValue({ results: [], total_pages: 0 });
});
afterEach(cleanup);
describe('draft selection and submission', () => {
    test('default media types, merged genres/providers, language and certification choices', async () => {
        const { onApply } = mount();
        await ready();
        expect(screen.getByRole('checkbox', { name: 'Movies' }).checked).toBe(true);
        expect(screen.getByRole('checkbox', { name: 'TV shows' }).checked).toBe(true);
        expect(screen.getByRole('checkbox', { name: 'People (text searches only)' }).checked).toBe(false);
        expect(screen.getAllByRole('checkbox', { name: 'Comedy' })).toHaveLength(1);
        expect(screen.getByRole('checkbox', { name: 'News (TV)' })).toBeTruthy();
        expect(screen.getAllByRole('checkbox', { name: 'Cinema' })).toHaveLength(1);
        expect(screen.queryByRole('option', { name: 'not valid' })).toBeNull();
        // Certification ordering is based on the API's numeric order, not its input order.
        expect([...screen.getByLabelText('Certification').options].map(o => o.value))
            .toEqual(['', 'movie:PG', 'movie:R', 'tv:TV-14']);
        apply();
        expect(onApply).toHaveBeenCalledWith({ mediaTypes: ['movie', 'tv'] });
    });
    test('library mode hides people and changes the automatic sort description', async () => {
        mount({ showSearch: false, library: true });
        await ready();
        expect(screen.queryByRole('checkbox', { name: /People/ })).toBeNull();
        expect(screen.getByRole('option', { name: 'Recently saved' })).toBeTruthy();
        expect(screen.getByText('Automatically sorts by recently saved.')).toBeTruthy();
        change('Sort by', 'rating');
        expect(screen.queryByText('Automatically sorts by recently saved.')).toBeNull();
    });
    test('edits are local until Apply; check and uncheck preserve other choices', async () => {
        const original = { genreIds: [1], providerIds: [10] };
        const { onApply } = mount({ filters: original });
        await ready();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Comedy' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Action (movies)' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'TV Plus' }));
        fireEvent.click(group('Availability').getByRole('checkbox', { name: 'Rent' }));
        change('Sort by', 'rating');
        change('Language', 'fr');
        change('From', '2020-01-01');
        change('To', '2021-01-01');
        change('Minimum rating', '0');
        change('Maximum rating', '10');
        change('Minimum votes', '0');
        fireEvent.change(group('Runtime (minutes)').getByLabelText('Minimum'), { target: { value: '1' } });
        fireEvent.change(group('Runtime (minutes)').getByLabelText('Maximum'), { target: { value: '180' } });
        expect(onApply).not.toHaveBeenCalled();
        expect(original).toEqual({ genreIds: [1], providerIds: [10] });
        apply();
        // Draft numbers remain strings here; normalization belongs to discoveryState.
        expect(onApply).toHaveBeenCalledWith({ mediaTypes: ['movie', 'tv'], genreIds: [2],
            providerIds: [10, 11], offerTypes: ['rent'], sort: 'rating', originalLanguage: 'fr',
            fromDate: '2020-01-01', toDate: '2021-01-01', minRating: '0', maxRating: '10',
            minVotes: '0', minRuntime: '1', maxRuntime: '180' });
    });
    // Availability has exactly five built-in choices. Vary selected count
    // through 0, 1, 2, n-1 and n; a sixth option cannot be selected in this UI.
    test.each([0, 1, 2, 4, 5])('selects %i of the five availability choices', async (count) => {
        const { onApply } = mount();
        await ready();
        const labels = ['Subscription', 'Free', 'With ads', 'Rent', 'Buy'];
        const ids = ['flatrate', 'free', 'ads', 'rent', 'buy'];
        const availability = group('Availability');
        expect(availability.getAllByRole('checkbox')).toHaveLength(5);
        for (const label of labels.slice(0, count))
            fireEvent.click(availability.getByRole('checkbox', { name: label, exact: true }));
        apply();
        expect(onApply).toHaveBeenCalledWith(count ? { mediaTypes: ['movie', 'tv'], offerTypes: ids.slice(0, count) } : { mediaTypes: ['movie', 'tv'] });
    });
    test('certification selects its media type; switching or clearing selection updates draft', async () => {
        const { onApply } = mount();
        await ready();
        change('Certification', 'tv:TV-14');
        expect(screen.getByRole('checkbox', { name: 'Movies' }).checked).toBe(false);
        expect(screen.getByRole('checkbox', { name: 'TV shows' }).checked).toBe(true);
        apply();
        expect(onApply).toHaveBeenLastCalledWith({ mediaTypes: ['tv'], certification: 'tv:TV-14' });
        fireEvent.click(screen.getByRole('checkbox', { name: 'Movies' }));
        expect(screen.getByLabelText('Certification').value).toBe('');
        change('Certification', 'movie:PG');
        change('Certification', '');
        apply();
        expect(onApply).toHaveBeenLastCalledWith({ mediaTypes: ['movie'], certification: '' });
    });
    test('previous selections remain available even when metadata omits them', async () => {
        const { onApply } = mount({ filters: { mediaTypes: ['movie'], genreIds: [999], providerIds: [888], originalLanguage: 'de', certification: 'movie:G' } });
        await ready();
        expect(screen.getByRole('checkbox', { name: 'Selected ID 999' }).checked).toBe(true);
        expect(screen.getByRole('checkbox', { name: 'Selected ID 888' }).checked).toBe(true);
        expect(screen.getByRole('option', { name: /German.*previous selection/ })).toBeTruthy();
        expect(screen.getByRole('option', { name: /movie:G.*previous selection/ })).toBeTruthy();
        apply();
        expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ genreIds: [999], providerIds: [888], originalLanguage: 'de', certification: 'movie:G' }));
    });
    test('Cancel does not apply; Reset restores defaults and resets selected keywords', async () => {
        const { onApply, onCancel } = mount({ filters: { mediaTypes: ['tv'], sort: 'newest', keywords: [{ id: 5, name: 'space' }] } });
        await ready();
        change('Find a keyword', 'another');
        click('Cancel');
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onApply).not.toHaveBeenCalled();
        click('Reset draft');
        expect(screen.getByLabelText('Find a keyword').value).toBe('');
        expect(screen.queryByRole('button', { name: 'Remove space' })).toBeNull();
        apply();
        expect(onApply).toHaveBeenCalledWith({ mediaTypes: ['movie', 'tv'] });
    });
    // Each row is a distinct validation exit. Direct form submission deliberately
    // bypasses browser constraints so we can exercise validateDraft itself.
    test.each([
        [{ mediaTypes: [] }, '', 'Select at least one media type.'],
        [{ mediaTypes: ['person'] }, '', 'Enter search text to search for people.'],
        [{ mediaTypes: ['person'], genreIds: [1] }, 'actor', 'People cannot be searched with title-specific filters.'],
        [{ fromDate: '2022-01-01', toDate: '2021-01-01' }, '', 'The start date must be before the end date.'],
        [{ minRating: -1 }, '', 'Rating must be between 0 and 10.'],
        [{ maxRating: 11 }, '', 'Rating must be between 0 and 10.'],
        [{ minRating: 8, maxRating: 2 }, '', 'Minimum rating cannot exceed maximum rating.'],
        [{ minRuntime: 0 }, '', 'Runtime must be a positive whole number of minutes.'],
        [{ maxRuntime: 1.5 }, '', 'Runtime must be a positive whole number of minutes.'],
        [{ minRuntime: 100, maxRuntime: 20 }, '', 'Minimum runtime cannot exceed maximum runtime.'],
        [{ mediaTypes: ['tv'], certification: 'movie:PG' }, '', 'Choose a certification that matches a selected media type.'],
        [{ keywords: [{ id: -1, name: 'invalid' }] }, '', 'Invalid keyword selection.'],
        [{ minVotes: -1 }, '', 'Minimum votes must be a nonnegative integer.']
    ])('rejects draft %j', async (filters, query, message) => {
        const { onApply, container } = mount({ filters, query });
        await ready();
        fireEvent.submit(container.querySelector('form'));
        expect(screen.getByRole('alert').textContent).toContain(message);
        expect(onApply).not.toHaveBeenCalled();
    });
    test('editing a rejected draft clears its error and permits a corrected submission', async () => {
        const { onApply } = mount({ filters: { minRating: 8, maxRating: 2 } });
        await ready();
        apply();
        expect(screen.getByRole('alert').textContent).toContain('Minimum rating');
        change('Maximum rating', '8');
        expect(screen.queryByRole('alert')).toBeNull();
        apply();
        expect(onApply).toHaveBeenCalledTimes(1);
    });
    test('a person-only search with text and no title filters is valid', async () => {
        const { onApply } = mount({ filters: { mediaTypes: ['person'] }, query: 'actor' });
        await ready();
        apply();
        expect(onApply).toHaveBeenCalledWith({ mediaTypes: ['person'] });
    });
});
describe('independent option requests', () => {
    test('both loading states; independently retry each failed API with fallback messages', async () => {
        const first = controlledRequest(), second = controlledRequest();
        getFilterOptions.mockReturnValueOnce(first.promise);
        getMenuMetadata.mockReturnValueOnce(second.promise);
        mount();
        expect(screen.getAllByRole('status')).toHaveLength(2);
        await fail(first, {});
        await fail(second, {});
        expect(screen.getByText(/Could not load filter options/)).toBeTruthy();
        expect(screen.getByText(/Could not load language and certification choices/)).toBeTruthy();
        click('Retry options');
        await screen.findByRole('checkbox', { name: 'Action (movies)' });
        expect(getMenuMetadata).toHaveBeenCalledTimes(1);
        click('Retry languages and certifications');
        await screen.findByRole('option', { name: 'French' });
        expect(getFilterOptions).toHaveBeenCalledTimes(2);
        expect(getMenuMetadata).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
    });
    test('server-supplied error messages are preserved for both option requests', async () => {
        getFilterOptions.mockRejectedValueOnce(new Error('Genres unavailable'));
        getMenuMetadata.mockRejectedValueOnce(new Error('Languages unavailable'));
        mount();
        await screen.findByText(/Genres unavailable/);
        await screen.findByText(/Languages unavailable/);
        expect(screen.getAllByRole('alert')).toHaveLength(2);
    });
    test('unmount cancels both metadata calls even when one later rejects', async () => {
        const first = controlledRequest(), second = controlledRequest();
        getFilterOptions.mockReturnValueOnce(first.promise);
        getMenuMetadata.mockReturnValueOnce(second.promise);
        const { unmount } = mount();
        const a = getFilterOptions.mock.calls[0][1].signal, b = getMenuMetadata.mock.calls[0][0].signal;
        unmount();
        expect(a.aborted).toBe(true);
        expect(b.aborted).toBe(true);
        await respond(first, options);
        await fail(second, new Error('late'));
    });
    // No fixed maximum for API-supplied genre/provider arrays. Vary the inner
    // list size while holding the other media type empty, then populate both.
    test.each([0, 1, 2, 6])('renders %i genre options without inventing choices', async (n) => {
        getFilterOptions.mockResolvedValueOnce({ movie: { genres: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Genre ${i + 1}` })) }, tv: { genres: [] } });
        mount();
        await screen.findByRole('option', { name: 'French' });
        expect(group('Genres (any selected)').queryAllByRole('checkbox')).toHaveLength(n);
    });
});
describe('keyword search, selection and pagination', () => {
    test('blank or whitespace query skips request; non-Enter key does not submit', async () => {
        mount();
        await ready();
        change('Find a keyword', '   ');
        expect(screen.getByRole('button', { name: 'Find keywords' }).disabled).toBe(true);
        fireEvent.keyDown(screen.getByLabelText('Find a keyword'), { key: 'Enter' });
        change('Find a keyword', 'space');
        fireEvent.keyDown(screen.getByLabelText('Find a keyword'), { key: 'a' });
        expect(searchKeywords).not.toHaveBeenCalled();
    });
    test.each([0, 1, 2, 5])('renders %i keyword results; selects and removes all', async (n) => {
        searchKeywords.mockResolvedValueOnce({ results: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Keyword ${i + 1}` })), total_pages: 1 });
        const { onApply } = mount();
        await ready();
        lookup('  space  ', true);
        expect(onApply).not.toHaveBeenCalled();
        expect(searchKeywords).toHaveBeenCalledWith('space', 1, { signal: expect.any(AbortSignal) });
        if (!n)
            await screen.findByText('No keywords found.');
        else
            await screen.findByRole('checkbox', { name: 'Keyword 1' });
        const pick = group('Keywords (any selected)');
        expect(pick.queryAllByRole('checkbox')).toHaveLength(n);
        for (let i = 1; i <= n; i++)
            fireEvent.click(pick.getByRole('checkbox', { name: `Keyword ${i}` }));
        apply();
        expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining(n ? { keywords: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Keyword ${i + 1}` })) } : { mediaTypes: ['movie', 'tv'] }));
        for (let i = 1; i <= n; i++)
            click(`Remove Keyword ${i}`);
        expect(pick.queryAllByRole('button', { name: /Remove/ })).toHaveLength(0);
    });
    test('page append deduplicates IDs, keeps selections, supports unchecking, and ends at last page', async () => {
        searchKeywords.mockResolvedValueOnce({ results: [{ id: 1, name: 'space' }], total_pages: 2 })
            .mockResolvedValueOnce({ results: [{ id: 1, name: 'space' }, { id: 2, name: 'moon' }], total_pages: 2 });
        const { onApply } = mount();
        await ready();
        lookup('space');
        fireEvent.click(await screen.findByRole('checkbox', { name: 'space' }));
        click('More keywords');
        await screen.findByRole('checkbox', { name: 'moon' });
        expect(screen.getAllByRole('checkbox', { name: 'space' })).toHaveLength(1);
        expect(screen.getByRole('checkbox', { name: 'space' }).checked).toBe(true);
        fireEvent.click(screen.getByRole('checkbox', { name: 'space' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'moon' }));
        expect(screen.queryByRole('button', { name: 'More keywords' })).toBeNull();
        apply();
        expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ keywords: [{ id: 2, name: 'moon' }] }));
    });
    test('failed later page retries the same query and page, retaining existing results', async () => {
        const pending = controlledRequest();
        searchKeywords.mockResolvedValueOnce({ results: [{ id: 1, name: 'space' }], total_pages: 2 })
            .mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ results: [], total_pages: 2 });
        mount();
        await ready();
        lookup('space');
        await screen.findByRole('checkbox', { name: 'space' });
        click('More keywords');
        expect(screen.getByRole('button', { name: 'More keywords' }).disabled).toBe(true);
        await fail(pending, new Error('Keyword server failed'));
        expect(screen.getByRole('alert').textContent).toContain('Keyword server failed');
        expect(screen.getByRole('checkbox', { name: 'space' })).toBeTruthy();
        click('Retry');
        await screen.findByRole('checkbox', { name: 'space' });
        await act(async () => { });
        expect(searchKeywords).toHaveBeenLastCalledWith('space', 2, { signal: expect.any(AbortSignal) });
        expect(screen.queryByRole('alert')).toBeNull();
    });
    test('new query aborts old query and ignores its delayed response', async () => {
        const old = controlledRequest(), current = controlledRequest();
        searchKeywords.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
        mount();
        await ready();
        lookup('old');
        const signal = searchKeywords.mock.calls[0][2].signal;
        lookup('new');
        expect(signal.aborted).toBe(true);
        await respond(current, { results: [{ id: 2, name: 'new result' }], total_pages: 1 });
        await respond(old, { results: [{ id: 1, name: 'old result' }], total_pages: 2 });
        expect(screen.getByRole('checkbox', { name: 'new result' })).toBeTruthy();
        expect(screen.queryByRole('checkbox', { name: 'old result' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'More keywords' })).toBeNull();
    });
    test('reset aborts pending keyword search; late rejection cannot display an error', async () => {
        const pending = controlledRequest();
        searchKeywords.mockReturnValueOnce(pending.promise);
        mount();
        await ready();
        lookup('space');
        const signal = searchKeywords.mock.calls[0][2].signal;
        click('Reset draft');
        expect(signal.aborted).toBe(true);
        await fail(pending, new Error('late'));
        expect(screen.queryByRole('alert')).toBeNull();
    });
    test('keyword error without a message uses fallback; missing results/pages are empty', async () => {
        searchKeywords.mockRejectedValueOnce({}).mockResolvedValueOnce({});
        mount();
        await ready();
        lookup('space');
        await screen.findByText(/Could not search keywords/);
        click('Retry');
        await screen.findByText('No keywords found.');
        expect(screen.queryByRole('button', { name: 'More keywords' })).toBeNull();
    });
    test('pagination respects maximum 500 even if API claims 501 pages', async () => {
        // One duplicate result keeps the rendered list small, allowing us to
        // exercise the actual page counter without creating 500 unique nodes.
        searchKeywords.mockResolvedValue({ results: [{ id: 1, name: 'space' }], total_pages: 501 });
        mount();
        await ready();
        lookup('space');
        await screen.findByRole('button', { name: 'More keywords' });
        for (let page = 2; page <= 500; page++) {
            await act(async () => { click('More keywords'); });
            if (page === 499)
                expect(screen.getByRole('button', { name: 'More keywords' })).toBeTruthy();
        }
        expect(searchKeywords).toHaveBeenCalledTimes(500);
        expect(searchKeywords).toHaveBeenLastCalledWith('space', 500, { signal: expect.any(AbortSignal) });
        expect(screen.queryByRole('button', { name: 'More keywords' })).toBeNull();
    }, 60000);
});
