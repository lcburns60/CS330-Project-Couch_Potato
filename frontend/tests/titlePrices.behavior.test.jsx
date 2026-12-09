// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import TitlePrices from '../src/components/TitlePrices.jsx';
import { getTitlePrices } from '../src/api/titlePrices.js';
import { controlledRequest, respond, fail } from './helpers/componentRequests.js';
// All pricing/grouping helpers stay real. Test their observable output rather
// than exporting private functions or relying on CSS class names.
vi.mock('../src/api/titlePrices.js', () => ({ getTitlePrices: vi.fn() }));
const offer = (overrides = {}) => ({ type: 'rent', priceSource: 'WM', wmSourceId: 11, priceStatus: 'known', price: 3.99, currency: 'USD', sourceName: 'Cinema', format: 'HD', ...overrides });
const sub = (overrides = {}) => offer({ type: 'sub', priceSource: 'SG', sgServiceId: 42, wmSourceId: undefined, serviceName: 'Stream Plus', planName: 'Standard', billingInterval: 'month', format: undefined, price: 10, ...overrides });
const provider = (id, options = [], overrides = {}) => ({ tmdbProviderId: id, providerName: `Provider ${id}`, options, ...overrides });
function mount(props = {}) { return render(<TitlePrices tmdbId={7} mediaType="movie" {...props}/>); }
function card(name) { return screen.getAllByRole('article').find(a => within(a).queryByRole('heading', { name, exact: true })); }
function category(article, name) { const heading = within(article).getByRole('heading', { name, exact: true }); return within(heading.parentElement); }
function rowTexts(article, name) { return category(article, name).getAllByRole('listitem').map(row => row.textContent); }
async function show(providers) { getTitlePrices.mockResolvedValueOnce({ providers }); mount(); await screen.findAllByRole('article'); }
beforeEach(() => { vi.resetAllMocks(); getTitlePrices.mockResolvedValue({ providers: [] }); });
afterEach(cleanup);
describe('request lifecycle and error handling', () => {
    test('passes media identity and signal to API, then removes loading state', async () => {
        const pending = controlledRequest();
        getTitlePrices.mockReturnValueOnce(pending.promise);
        mount();
        expect(screen.getByRole('status').textContent).toContain('Loading prices');
        expect(getTitlePrices).toHaveBeenCalledWith(7, 'movie', { signal: expect.any(AbortSignal) });
        await respond(pending, { providers: [provider(1, [offer()])] });
        expect(screen.queryByRole('status')).toBeNull();
        expect(screen.getByText('$3.99')).toBeTruthy();
    });
    test('server error displayed without misleading empty result', async () => {
        getTitlePrices.mockRejectedValueOnce(new Error('Prices unavailable'));
        mount();
        expect((await screen.findByRole('alert')).textContent).toBe('Prices unavailable');
        expect(screen.queryByText('No priced offers found for this title.')).toBeNull();
    });
    test.each([{}, { providers: null }, { providers: [] }, { providers: [provider(1, [])] }, { providers: [provider(1, null)] }])('empty pricing response %j', async (data) => {
        getTitlePrices.mockResolvedValueOnce(data);
        mount();
        await screen.findByText('No priced offers found for this title.');
        expect(screen.queryByRole('article')).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    });
    test.each(['resolve', 'reject'])('changing ID aborts old request and ignores late %s', async (outcome) => {
        const old = controlledRequest(), next = controlledRequest();
        getTitlePrices.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
        const view = mount();
        const signal = getTitlePrices.mock.calls[0][2].signal;
        view.rerender(<TitlePrices tmdbId={8} mediaType="movie"/>);
        expect(signal.aborted).toBe(true);
        expect(getTitlePrices).toHaveBeenLastCalledWith(8, 'movie', { signal: expect.any(AbortSignal) });
        await respond(next, { providers: [provider(2, [offer({ price: 8 })])] });
        if (outcome === 'resolve')
            await respond(old, { providers: [provider(1, [offer()])] });
        else
            await fail(old, new Error('Old error'));
        expect(screen.getByText('$8.00')).toBeTruthy();
        expect(screen.queryByText('$3.99')).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    });
    test('changing only media type resets previous data and refetches', async () => {
        getTitlePrices.mockResolvedValueOnce({ providers: [provider(1, [offer()])] });
        const view = mount();
        await screen.findByText('$3.99');
        const pending = controlledRequest();
        getTitlePrices.mockReturnValueOnce(pending.promise);
        view.rerender(<TitlePrices tmdbId={7} mediaType="show"/>);
        expect(screen.getByRole('status')).toBeTruthy();
        expect(screen.queryByText('$3.99')).toBeNull();
        expect(getTitlePrices).toHaveBeenLastCalledWith(7, 'show', { signal: expect.any(AbortSignal) });
        await respond(pending, { providers: [] });
        expect(screen.getByText('No priced offers found for this title.')).toBeTruthy();
    });
    test('unmount cancels the active price request', async () => {
        const pending = controlledRequest();
        getTitlePrices.mockReturnValueOnce(pending.promise);
        const { unmount } = mount();
        const signal = getTitlePrices.mock.calls[0][2].signal;
        unmount();
        expect(signal.aborted).toBe(true);
        await fail(pending, new Error('late'));
    });
});
describe('known-price filtering, grouping and loop boundaries', () => {
    // Each row reaches a different short-circuit condition in hasKnownPrice.
    test.each([null, undefined, offer({ priceStatus: 'unknown' }), offer({ price: null }), offer({ price: undefined }), offer({ price: 'bad' }), offer({ price: Infinity }), offer({ price: -0.01 })])('rejects unknown or invalid price %j', async (option) => {
        getTitlePrices.mockResolvedValueOnce({ providers: [provider(1, [option])] });
        mount();
        await screen.findByText('No priced offers found for this title.');
        expect(screen.queryByRole('article')).toBeNull();
    });
    test.each([[0, '$0.00'], ['4.50', '$4.50'], [0.01, '$0.01']])('displays valid boundary price %j', async (price, label) => {
        await show([provider(1, [offer({ price })])]);
        expect(screen.getByText(label)).toBeTruthy();
    });
    // Nested loops: hold the outer provider count at one and vary offers.
    // API lists have no declared maximum, so n-1/n/n+1 is not fabricated.
    test.each([0, 1, 2, 7])('one provider with %i distinct offers', async (count) => {
        const offers = Array.from({ length: count }, (_, i) => offer({ price: i + 1 }));
        getTitlePrices.mockResolvedValueOnce({ providers: [provider(1, offers)] });
        mount();
        if (!count)
            await screen.findByText('No priced offers found for this title.');
        else {
            await screen.findByRole('article');
            expect(category(card('Provider 1'), 'Rent').getAllByRole('listitem')).toHaveLength(count);
        }
    });
    // Work outward: hold the inner offer count at a typical two per provider.
    test.each([0, 1, 2, 5])('%i independent providers with two offers each', async (count) => {
        getTitlePrices.mockResolvedValueOnce({ providers: Array.from({ length: count }, (_, i) => provider(i + 1, [offer(), offer({ price: 5 })])) });
        mount();
        if (!count)
            await screen.findByText('No priced offers found for this title.');
        else {
            await screen.findAllByRole('article');
            expect(screen.getAllByRole('article')).toHaveLength(count);
            for (let i = 1; i <= count; i++)
                expect(category(card(`Provider ${i}`), 'Rent').getAllByRole('listitem')).toHaveLength(2);
        }
    });
    test('same SG service aliases merge, deduplicate offers and recover later logo', async () => {
        const standard = sub();
        await show([provider(1, [standard], { providerName: 'Alias A' }), provider(2, [standard, sub({ planName: 'Premium', price: 15 })], { providerName: 'Alias B', logoUrl: 'https://example.test/logo.png' })]);
        expect(screen.getAllByRole('article')).toHaveLength(1);
        expect(card('Stream Plus')).toBeTruthy();
        expect(screen.getAllByText('$10.00/mo')).toHaveLength(1);
        expect(screen.getByText('$15.00/mo')).toBeTruthy();
        expect(screen.getByRole('img', { name: 'Stream Plus logo' }).getAttribute('src')).toBe('https://example.test/logo.png');
    });
    test('SG aliases without serviceName fall back to providerName', async () => {
        await show([provider(1, [sub({ serviceName: '' })])]);
        expect(card('Provider 1')).toBeTruthy();
    });
    test.each([
        [[sub({ sgServiceId: null })]], [[sub({ sgServiceId: undefined })]], [[sub({ priceSource: 'WM' })]],
        [[sub(), sub({ sgServiceId: 99, planName: 'Other' })]], [[sub(), offer()]]
    ])('non-exclusive SG subscription options remain separate TMDB groups %j', async (options) => {
        await show([provider(1, options), provider(2, options)]);
        expect(screen.getAllByRole('article')).toHaveLength(2);
        expect(card('Provider 1')).toBeTruthy();
        expect(card('Provider 2')).toBeTruthy();
    });
    test('same TMDB provider merges offers even without exclusive SG service', async () => {
        await show([provider(1, [offer()]), provider(1, [offer({ price: 6 })])]);
        expect(screen.getAllByRole('article')).toHaveLength(1);
        expect(rowTexts(card('Provider 1'), 'Rent')).toHaveLength(2);
    });
    test('empty or unpriced provider skipped while another provider remains visible', async () => {
        await show([provider(1, [offer({ priceStatus: 'unknown' })]), provider(2, [offer()])]);
        expect(card('Provider 1')).toBeUndefined();
        expect(card('Provider 2')).toBeTruthy();
    });
});
describe('plan presentation and ordering', () => {
    test('groups monthly/annual plan on one row; sorts monthly first and annual-only by monthly equivalent', async () => {
        await show([provider(1, [sub({ planName: 'Standard', price: 96, billingInterval: 'year' }), sub({ planName: 'Standard', price: 10 }), sub({ planName: 'Annual only', price: 60, billingInterval: 'year' }), sub({ planName: 'Premium', price: 15 }), sub({ planName: 'Alpha', price: 15 })])]);
        const rows = rowTexts(card('Stream Plus'), 'Subscriptions');
        expect(rows).toHaveLength(4);
        expect(rows[0]).toContain('Annual only');
        expect(rows[1]).toContain('Standard');
        expect(rows[1].indexOf('$10.00/mo')).toBeLessThan(rows[1].indexOf('$96.00/yr'));
        expect(rows[2]).toContain('Alpha');
        expect(rows[3]).toContain('Premium');
    });
    test('does not combine plans with different currency or service identity', async () => {
        await show([provider(1, [sub({ price: 8, currency: 'USD' }), sub({ price: 90, currency: 'EUR', billingInterval: 'year' }), sub({ sgServiceId: 99, price: 7 })])]);
        expect(rowTexts(card('Provider 1'), 'Subscriptions')).toHaveLength(3);
    });
    // Each predicate alone identifies a bundle. A WM subscription or rental
    // with the same wording must not satisfy the SG-specific bundle rule.
    test.each([
        { relationshipType: 'bundle_component' }, { priceApplicability: 'bundle_option' },
        { serviceName: 'Family Bundle' }, { planName: 'Family Bundle' }
    ])('recognizes bundle by %j', async (overrides) => {
        await show([provider(1, [sub(overrides)])]);
        expect(screen.getByRole('heading', { name: 'Bundles' })).toBeTruthy();
        expect(screen.queryByRole('heading', { name: 'Subscriptions' })).toBeNull();
    });
    test('generic bundle without a service name retains its plan label', async () => {
        await show([provider(1, [sub({ serviceName: '', planName: 'Bundle with ads' })])]);
        expect(category(card('Provider 1'), 'Bundles').getByText('Bundle with ads')).toBeTruthy();
    });
    test('generic bundle label includes the descriptive service name', async () => {
        await show([provider(1, [sub({ serviceName: 'Stream + Sports', planName: 'Bundle without ads' })])]);
        expect(screen.getByText('Stream + Sports (without ads)')).toBeTruthy();
    });
    test('separates subscription, rent, buy and bundles; uses default labels when plan/format absent', async () => {
        await show([provider(1, [sub({ priceSource: 'WM', planName: '', format: '', serviceName: 'Bundle' }), offer({ format: undefined }), offer({ type: 'buy', price: 12, format: '4K' }), sub({ planName: 'Family Bundle', price: 20 })])]);
        const a = card('Provider 1');
        expect(category(a, 'Subscriptions').getByText('Subscription')).toBeTruthy();
        expect(category(a, 'Rent').getByText('Digital')).toBeTruthy();
        expect(category(a, 'Buy').getByText('4K')).toBeTruthy();
        expect(category(a, 'Bundles').getByText('Family Bundle')).toBeTruthy();
    });
    test('rental formats sort by price then label and duplicate identities are suppressed', async () => {
        const same = offer({ format: 'HD', price: 3 });
        await show([provider(1, [offer({ format: 'UHD', price: 5 }), same, same, offer({ format: 'SD', price: 3 })])]);
        const rows = rowTexts(card('Provider 1'), 'Rent');
        expect(rows).toHaveLength(3);
        expect(rows[0]).toContain('HD');
        expect(rows[1]).toContain('SD');
        expect(rows[2]).toContain('UHD');
    });
    test('TV unit note appears only when scope is unspecified', async () => {
        await show([provider(1, [offer(), offer({ type: 'buy', price: 9, priceScope: 'unspecified_tv_unit' })])]);
        expect(screen.getByText('TV unit; scope unconfirmed')).toBeTruthy();
        expect(screen.getByText(/TV rental and purchase prices may refer/)).toBeTruthy();
    });
    test('no TV scope note for ordinary price', async () => {
        await show([provider(1, [offer()])]);
        expect(screen.queryByText(/TV rental and purchase prices may refer/)).toBeNull();
    });
});
describe('price formatting, safe offer links and logos', () => {
    test.each(['http://example.test', 'javascript:alert(1)', '//example.test', null, 123])('non-HTTPS or invalid URL %j is not clickable', async (webUrl) => {
        await show([provider(1, [offer({ webUrl })])]);
        expect(screen.getByText('$3.99')).toBeTruthy();
        expect(screen.queryByRole('link')).toBeNull();
    });
    test('HTTPS link opens a new tab without opener access', async () => {
        await show([provider(1, [offer({ webUrl: 'https://example.test/watch' })])]);
        const link = screen.getByRole('link', { name: 'View rent offer for $3.99 at Cinema' });
        expect(link.getAttribute('href')).toBe('https://example.test/watch');
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel').split(/\s+/)).toEqual(expect.arrayContaining(['noopener', 'noreferrer']));
    });
    test.each([[undefined, '$3.99'], ['EUR', '€3.99'], ['bad currency', '3.99 bad currency']])('formats currency %j, including fallback', async (currency, text) => {
        await show([provider(1, [offer({ currency })])]);
        expect(screen.getByText(text)).toBeTruthy();
    });
    test('image load failure changes logo to fallback initial', async () => {
        await show([provider(1, [offer()], { providerName: 'Cinema', logoUrl: 'https://example.test/logo.png' })]);
        fireEvent.error(screen.getByRole('img', { name: 'Cinema logo' }));
        expect(screen.queryByRole('img', { name: 'Cinema logo' })).toBeNull();
        expect(screen.getByText('C')).toBeTruthy();
    });
    test('missing provider name and logo use question-mark fallback', async () => {
        await show([provider(1, [offer()], { providerName: '' })]);
        expect(screen.getByText('?')).toBeTruthy();
    });
});
