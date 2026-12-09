import { afterEach, expect, test, vi } from 'vitest';

// server.js is the small executable entry point. Replace app.listen so
// importing it cannot bind a real network port or start an HTTP server.
const { listen } = vi.hoisted(() => ({listen:vi.fn()}));
vi.mock('../app.js', () => ({default:{listen}}));
vi.mock('../config/env.js', () => ({default:{port:5175}}));
afterEach(()=>vi.restoreAllMocks());
test('starts listening on configured port and logs when ready', async () => {
    const log=vi.spyOn(console,'log').mockImplementation(()=>{});
    listen.mockImplementation((port,ready)=>ready());
    await import('../server.js');
    expect(listen).toHaveBeenCalledWith(5175,expect.any(Function));
    expect(log).toHaveBeenCalledWith('Server is running on 5175');
});
