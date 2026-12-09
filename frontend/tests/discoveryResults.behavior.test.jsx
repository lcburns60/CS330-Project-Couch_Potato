// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DiscoveryResults from '../src/components/DiscoveryResults.jsx';
import { filterMedia, getFilterOptions } from '../src/api/mediaFilter.js';
import { sessionKey, writeSession, RESULT_TTL_MS } from '../src/utils/discoverySession.mjs';
import { controlledRequest, respond, fail } from './helpers/componentRequests.js';
vi.mock('../src/api/mediaFilter.js', () => ({ filterMedia: vi.fn(), getFilterOptions: vi.fn() }));
// MediaCards is outside this component's responsibility. Expose the items
// handed to it without depending on card CSS, images, or saved-list context.
vi.mock('../src/pages/mediacards', () => ({ default: ({ sectionTitle, items, showAll }) => (<section aria-label={sectionTitle}><h2>{sectionTitle}</h2><ul aria-label="Rendered titles">
        {items.map(item => <li key={`${item.media_type}:${item.id}`}>{item.title}</li>)}
    </ul><span>{showAll ? 'All titles' : 'Limited titles'}</span></section>) }));
const title = (id, name = `Title ${id}`, type = 'movie') => ({ id, title: name, media_type: type });
const page = (results = [], hasMore = false, nextPage = 2) => ({ results, hasMore, nextPage, totalPagesByType: { movie: 3, tv: 2 } });
const base = { streaming: false, isFiltered: true, filters: {}, query: '', activeCategory: null, request: { query: '', mediaTypes: ['movie'] } };
const cacheKey = sessionKey('/search', 'results');
function mount(overrides = {}) {
    const element = extra => <MemoryRouter initialEntries={['/search']}><DiscoveryResults discovery={{ ...base, ...extra }} defaultContent={<p>Default sections</p>}/></MemoryRouter>;
    const view = render(element(overrides));
    return { ...view, change: extra => view.rerender(element(extra)) };
}
const more = () => fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
const names = () => within(screen.getByRole('list', { name: 'Rendered titles' })).getAllByRole('listitem').map(li => li.textContent);
beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); filterMedia.mockResolvedValue(page()); getFilterOptions.mockResolvedValue({}); });
afterEach(() => { cleanup(); sessionStorage.clear(); });
describe('discovery mode selection and result state', () => {
    test('unfiltered mode displays default content and makes neither API request', () => {
        mount({ isFiltered: false });
        expect(screen.getByText('Default sections')).toBeTruthy();
        expect(filterMedia).not.toHaveBeenCalled();
        expect(getFilterOptions).not.toHaveBeenCalled();
    });
    test.each([
        [{ query: 'space', activeCategory: 'Movies' }, 'Search results for “space”'],
        [{ activeCategory: 'Movies' }, 'Movies'],
        [{}, 'Filtered results']
    ])('selects heading for discovery %j', async (overrides, heading) => {
        mount(overrides);
        await screen.findByText('No matching results found.');
        expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    });
    test('loading, populated results and cached snapshot', async () => {
        const pending = controlledRequest();
        filterMedia.mockReturnValueOnce(pending.promise);
        mount();
        expect(screen.getByRole('status').textContent).toContain('Loading results');
        expect(filterMedia).toHaveBeenCalledWith({ ...base.request, page: 1 }, { signal: expect.any(AbortSignal) });
        await respond(pending, page([title(1)]));
        expect(names()).toEqual(['Title 1']);
        expect(screen.getByText('All titles')).toBeTruthy();
        expect(screen.queryByRole('status')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull();
        expect(JSON.parse(sessionStorage.getItem(cacheKey))).toMatchObject({ requestKey: JSON.stringify(base.request), items: [title(1)], pageInfo: { hasMore: false } });
    });
    // Array size is not capped by this component: zero, one, two, typical.
    test.each([0, 1, 2, 8])('renders %i returned titles', async (n) => {
        filterMedia.mockResolvedValueOnce(page(Array.from({ length: n }, (_, i) => title(i + 1))));
        mount();
        if (n === 0)
            await screen.findByText('No matching results found.');
        else {
            await screen.findByText('Title 1');
            expect(names()).toHaveLength(n);
        }
    });
    test('empty page with more pages available is not a terminal no-results state', async () => {
        filterMedia.mockResolvedValueOnce(page([], true, 4)).mockResolvedValueOnce(page([title(9)]));
        mount();
        await screen.findByText('No matches on the loaded pages. More pages are available.');
        more();
        await screen.findByText('Title 9');
        expect(filterMedia).toHaveBeenLastCalledWith({ ...base.request, page: 4, totalPagesByType: { movie: 3, tv: 2 } }, { signal: expect.any(AbortSignal) });
    });
    test('next page appends unique type/ID pairs and disables duplicate requests while pending', async () => {
        const pending = controlledRequest();
        filterMedia.mockResolvedValueOnce(page([title(1), title(2)], true, 3)).mockReturnValueOnce(pending.promise);
        mount();
        await screen.findByText('Title 1');
        more();
        const button = screen.getByRole('button', { name: 'Loading...' });
        expect(button.disabled).toBe(true);
        fireEvent.click(button);
        expect(filterMedia).toHaveBeenCalledTimes(2);
        await respond(pending, page([title(2), title(2, 'TV 2', 'tv'), title(3), title(3)]));
        expect(names()).toEqual(['Title 1', 'Title 2', 'TV 2', 'Title 3']);
        expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull();
    });
    test.each([new Error('Discovery unavailable'), {}])('first-page failure and retry (%j)', async (error) => {
        filterMedia.mockRejectedValueOnce(error).mockResolvedValueOnce(page([title(1)]));
        mount();
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain(error.message || 'Unable to load results.');
        expect(screen.queryByText('No matching results found.')).toBeNull();
        fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
        await screen.findByText('Title 1');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(filterMedia).toHaveBeenLastCalledWith({ ...base.request, page: 1 }, { signal: expect.any(AbortSignal) });
    });
    test('failed later page keeps earlier titles and retries exactly that page', async () => {
        filterMedia.mockResolvedValueOnce(page([title(1)], true, 5)).mockRejectedValueOnce(new Error('Later page failed')).mockResolvedValueOnce(page([title(2)]));
        mount();
        await screen.findByText('Title 1');
        more();
        const alert = await screen.findByRole('alert');
        expect(names()).toEqual(['Title 1']);
        expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull();
        fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
        await screen.findByText('Title 2');
        expect(names()).toEqual(['Title 1', 'Title 2']);
        expect(filterMedia.mock.calls[1][0]).toEqual(filterMedia.mock.calls[2][0]);
    });
});
describe('cache and cancellation', () => {
    test('valid cached pages restore immediately; Load More resumes the stored next page', async () => {
        const { results, ...pageInfo } = page([title(1), title(2)], true, 7);
        writeSession(cacheKey, { savedAt: Date.now(), requestKey: JSON.stringify(base.request), items: results, pageInfo });
        filterMedia.mockResolvedValueOnce(page([title(3)]));
        mount();
        expect(names()).toEqual(['Title 1', 'Title 2']);
        expect(filterMedia).not.toHaveBeenCalled();
        more();
        await screen.findByText('Title 3');
        expect(filterMedia).toHaveBeenCalledWith({ ...base.request, page: 7, totalPagesByType: pageInfo.totalPagesByType }, { signal: expect.any(AbortSignal) });
    });
    test.each(['expired', 'different request', 'invalid JSON'])('ignores %s cache', async (kind) => {
        if (kind === 'invalid JSON')
            sessionStorage.setItem(cacheKey, '{bad');
        else
            writeSession(cacheKey, { savedAt: Date.now() - (kind === 'expired' ? RESULT_TTL_MS : 0), requestKey: kind === 'different request' ? 'other' : JSON.stringify(base.request), items: [title(99)], pageInfo: { hasMore: false } });
        filterMedia.mockResolvedValueOnce(page([title(1)]));
        mount();
        await screen.findByText('Title 1');
        expect(screen.queryByText('Title 99')).toBeNull();
        expect(filterMedia).toHaveBeenCalledTimes(1);
    });
    test.each(['resolve', 'reject'])('changed search aborts old request and ignores late %s', async (outcome) => {
        const old = controlledRequest(), next = controlledRequest();
        filterMedia.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
        const view = mount();
        const oldSignal = filterMedia.mock.calls[0][1].signal;
        view.change({ query: 'new', request: { query: 'new' } });
        expect(oldSignal.aborted).toBe(true);
        await respond(next, page([title(2)]));
        if (outcome === 'resolve')
            await respond(old, page([title(1)]));
        else
            await fail(old, new Error('Old error'));
        expect(names()).toEqual(['Title 2']);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(JSON.parse(sessionStorage.getItem(cacheKey)).items).toEqual([title(2)]);
    });
    test('unmount aborts outstanding request', async () => {
        const pending = controlledRequest();
        filterMedia.mockReturnValueOnce(pending.promise);
        const { unmount } = mount();
        const signal = filterMedia.mock.calls[0][1].signal;
        unmount();
        expect(signal.aborted).toBe(true);
        await respond(pending, page([title(1)]));
        expect(sessionStorage.getItem(cacheKey)).toBeNull();
    });
});
describe('streaming service directory', () => {
    test('streaming mode takes precedence and defaults region to US', async () => {
        const pending = controlledRequest();
        getFilterOptions.mockReturnValueOnce(pending.promise);
        mount({ streaming: true, isFiltered: false });
        expect(screen.getByRole('status').textContent).toContain('Loading services');
        expect(getFilterOptions).toHaveBeenCalledWith({ region: 'US' }, { signal: expect.any(AbortSignal) });
        expect(filterMedia).not.toHaveBeenCalled();
        await respond(pending, {});
        expect(screen.getByText('No providers found.')).toBeTruthy();
    });
    test('merges movie/TV providers, sorts names, and permits missing logos', async () => {
        getFilterOptions.mockResolvedValueOnce({ movie: { providers: [{ provider_id: 2, provider_name: 'Zeta', logo_path: '/z.png' }] }, tv: { providers: [{ provider_id: 2, provider_name: 'Zeta' }, { provider_id: 1, provider_name: 'Alpha' }] } });
        mount({ streaming: true, filters: { region: 'CA' } });
        await screen.findByText('Alpha');
        expect(screen.getByRole('heading', { name: 'Streaming Services (CA)' })).toBeTruthy();
        const rows = screen.getAllByRole('listitem');
        expect(rows.map(li => li.textContent)).toEqual(['Alpha', 'Zeta']);
        expect(rows[0].querySelector('img')).toBeNull();
        expect(rows[1].querySelector('img').getAttribute('src')).toContain('/z.png');
    });
    test.each([new Error('Directory down'), {}])('directory failure and retry (%j)', async (error) => {
        getFilterOptions.mockRejectedValueOnce(error).mockResolvedValueOnce({});
        mount({ streaming: true });
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain(error.message || 'Unable to load services.');
        fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
        await screen.findByText('No providers found.');
        expect(getFilterOptions).toHaveBeenCalledTimes(2);
    });
    test.each(['resolve', 'reject'])('region change aborts old directory request, ignores late %s', async (outcome) => {
        const old = controlledRequest(), next = controlledRequest();
        getFilterOptions.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
        const view = mount({ streaming: true, filters: { region: 'US' } });
        const signal = getFilterOptions.mock.calls[0][1].signal;
        view.change({ streaming: true, filters: { region: 'CA' } });
        expect(signal.aborted).toBe(true);
        await respond(next, { tv: { providers: [{ provider_id: 2, provider_name: 'Current' }] } });
        if (outcome === 'resolve')
            await respond(old, { movie: { providers: [{ provider_id: 1, provider_name: 'Old' }] } });
        else
            await fail(old, new Error('Old'));
        expect(screen.getByText('Current')).toBeTruthy();
        expect(screen.queryByText('Old')).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    });
});
