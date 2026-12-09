import { afterEach, expect, test, vi } from 'vitest';
import request from 'supertest';

// The routing logic is covered by Part 1. Here, substitute no-op route
// middleware so testing app startup never imports the database or API clients.
const { config, pass } = vi.hoisted(() => ({
    config: {nodeEnv:'test',frontendUrl:'http://localhost:5173'},
    pass: (_req,_res,next)=>next()
}));
vi.mock('../config/env.js',()=>({default:config}));
vi.mock('../routes/account.js',()=>({default:pass}));
vi.mock('../routes/auth.js',()=>({default:pass}));
vi.mock('../routes/reviews.js',()=>({default:pass}));
vi.mock('../routes/titlePrices.js',()=>({titlePricesRouter:pass}));
vi.mock('../routes/tmdbRoutes.js',()=>({default:pass}));
vi.mock('../routes/userMedia.js',()=>({default:pass}));
afterEach(()=>vi.restoreAllMocks());

test.each([
    ['test',false,false], ['development',false,true], ['production',1,true]
])('environment %s configures proxy trust and request logging', async (env,trust,logging)=>{
    // app.js reads config at module evaluation time, not per request.
    vi.resetModules();
    config.nodeEnv=env;
    const log=vi.spyOn(console,'log').mockImplementation(()=>{});
    const {default:app}=await import('../app.js');
    expect(app.get('trust proxy')).toBe(trust);
    const response=await request(app).get('/health').set('Origin',config.frontendUrl);
    expect(response.body).toEqual({ok:true,env});
    expect(log).toHaveBeenCalledTimes(logging?1:0);
    if(logging) expect(log).toHaveBeenCalledWith(expect.stringContaining('GET /health — Origin: http://localhost:5173'));
    // The logging middleware has a fallback for requests without Origin.
    await request(app).get('/health');
    if(logging) expect(log).toHaveBeenLastCalledWith(expect.stringContaining('Origin: n/a'));
});
