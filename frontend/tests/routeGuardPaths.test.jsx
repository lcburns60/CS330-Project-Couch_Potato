// @vitest-environment jsdom
import React from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { RequireAuth, RedirectIfAuthenticated } from '../src/components/RouteGuards.jsx';
import { useAuth } from '../src/context/AuthContext.jsx';
vi.mock('../src/context/AuthContext.jsx',()=>({useAuth:vi.fn()}));
afterEach(cleanup);
function Login(){const location=useLocation();return <p>Login from {location.state?.from?.pathname||'none'}</p>;}
// Keep the actual router. Assert navigation destinations, not CSS or markup
// details, so future visual changes are unlikely to break these tests.
function mount(path){return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route element={<RequireAuth/>}><Route path="/private" element={<p>Private content</p>}/></Route>
    <Route element={<RedirectIfAuthenticated/>}><Route path="/login" element={<Login/>}/></Route>
    <Route path="/home" element={<p>Home content</p>}/>
</Routes></MemoryRouter>);}
test.each(['/private','/login'])('loading session prevents redirect at %s',path=>{
    useAuth.mockReturnValue({loading:true,authenticated:false});mount(path);
    expect(screen.getByText('Checking your session...')).toBeTruthy();expect(screen.queryByText('Home content')).toBeNull();
});
test('protected redirect remembers original location',async()=>{
    useAuth.mockReturnValue({loading:false,authenticated:false});mount('/private');expect(await screen.findByText('Login from /private')).toBeTruthy();
});
test('guest may visit login route',()=>{
    useAuth.mockReturnValue({loading:false,authenticated:false});mount('/login');expect(screen.getByText('Login from none')).toBeTruthy();
});
test('authenticated user is redirected from login to home',async()=>{
    useAuth.mockReturnValue({loading:false,authenticated:true});mount('/login');expect(await screen.findByText('Home content')).toBeTruthy();
});
