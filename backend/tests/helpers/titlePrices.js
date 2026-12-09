import { vi } from 'vitest';

// This is a query dispatcher, NOT an imitation MySQL engine. The service
// still builds real SQL, but SELECTs return fixture rows and writes are spies.
// Unknown SQL is rejected rather than silently returning the wrong rows.
// Keep schema-dependent names in this file when the database layout changes.
export const NOW = new Date('2026-12-08T12:00:00Z').getTime();
export const DAY = 86400000;
export const MINUTE = 60000;
export const TITLE = 123;
export const WM_TITLE = 987;
export const snapshot = (age = DAY, overrides = {}) => ({
    last_success_at: new Date(NOW - age), last_attempt_at: new Date(NOW - age),
    fetch_status: 'success', ...overrides
});
export const mapping = (system = 'WM', id = 1, external = 11, overrides = {}) => ({
    tmdb_provider_id: id, tmdb_provider_name: `Provider ${id}`,
    source_system: system, external_provider_id: external,
    relationship_type: 'direct', ...overrides
});
export const plan = (id = 1, service = 21, overrides = {}) => ({
    plan_price_id: id, sg_service_id: service, service_name: 'Subscription',
    plan_name: `Plan ${id}`, price: '9.99', currency: 'USD', billing_interval_unit: 'month',
    monthly_equivalent: '9.99', verification_status: 'verified', price_checked_date: '2026-12-01',
    source_url: 'https://example.com/prices', service_url: 'https://example.com', ...overrides
});
export const offer = (id = 11, overrides = {}) => ({
    wm_source_id: id, source_name: 'Streaming provider', offer_format: 'HD',
    price: '3.99', currency: 'USD', raw_price: '3.99', web_url: 'https://example.com/watch',
    fetched_at: new Date(NOW), ...overrides
});
export const source = (type = 'rent', id = 11, overrides = {}) => ({
    source_id: id, name: 'Streaming provider', type, region: 'US', format: 'HD',
    price: 3.99, web_url: 'https://example.com/watch', ...overrides
});
export const compactSql = sql => sql.replace(/\s+/g, ' ').trim();

// Each test gets fresh fixtures, connection spies, and independent state.
// poolSnapshot is the state before a refresh; lockSnapshot can simulate another
// worker updating the database while this worker waits to acquire its lock.
export function makeDatabase() {
    const state = {
        mappings: [mapping()], plans: [], titleRows: [{watchmode_id: WM_TITLE}],
        poolSnapshot: snapshot(), lockSnapshot: undefined,
        offers: { sub: [], rent: [offer()], buy: [] },
        lockRows: [{acquired:1}], afterRefresh: undefined,
        fail: null, readCount: 0
    };
    const connection = {
        execute: vi.fn(), beginTransaction: vi.fn().mockResolvedValue(undefined),
        commit: vi.fn().mockResolvedValue(undefined), rollback: vi.fn().mockResolvedValue(undefined),
        release: vi.fn()
    };
    const rows = values => [values, []]; // mysql2 returns [rows, field metadata].
    const write = () => [{affectedRows:1}, []];
    const poolExecute = vi.fn(async (raw, params) => {
        const sql = compactSql(raw);
        if (sql.includes('FROM provider_id_map')) return rows(state.mappings);
        if (sql.includes('FROM sg_plan_prices')) return rows(state.plans);
        if (sql.includes('FROM wm_title_id_map')) return rows(state.titleRows);
        if (sql.includes('FROM wm_title_fetches')) {
            state.readCount++;
            const value = state.readCount > 1 && state.afterRefresh !== undefined
                ? state.afterRefresh : state.poolSnapshot;
            return rows(value ? [value] : []);
        }
        const match = sql.match(/FROM wm_(sub|rent|buy)_prices/);
        if (match) return rows(state.offers[match[1]]);
        throw new Error(`Unexpected pool SQL: ${sql}`);
    });
    connection.execute.mockImplementation(async (raw, params) => {
        const sql = compactSql(raw);
        // Inject failures by SQL meaning rather than fragile call numbering.
        if (state.fail && state.fail(sql, params)) throw new Error('simulated SQL failure');
        if (sql.startsWith('SELECT GET_LOCK')) return rows(state.lockRows);
        if (sql.startsWith('SELECT RELEASE_LOCK')) return rows([{released:1}]);
        if (sql.includes('FROM wm_title_fetches')) {
            const value = state.lockSnapshot === undefined ? state.poolSnapshot : state.lockSnapshot;
            return rows(value ? [value] : []);
        }
        if (/^(DELETE FROM wm_(sub|rent|buy)_prices|INSERT INTO wm_(sub|rent|buy)_prices|INSERT INTO wm_title_fetches)/.test(sql)) return write();
        throw new Error(`Unexpected connection SQL: ${sql}`);
    });
    return { state, connection, poolExecute, getConnection: vi.fn().mockResolvedValue(connection) };
}

// Utility for checking which SQL operations occurred without depending on
// formatting, indentation, or unrelated queries in the same test.
export function callsMatching(mock, pattern) {
    return mock.mock.calls.filter(([sql]) => pattern.test(compactSql(sql)));
}
