// @vitest-environment jsdom
import React from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigationType } from 'react-router-dom';
import LoginPage from '../src/pages/login.jsx';
import SignUpPage from '../src/pages/signup.jsx';
import { ApiError, authApi } from '../src/api/client.js';
import { useAuth } from '../src/context/AuthContext.jsx';
import { controlledRequest, respond, fail } from './helpers/componentRequests.js';
// Keep the real ApiError class: the pages use instanceof to distinguish API
// errors from network errors. No real backend or environment secrets needed.
vi.mock('../src/api/client.js', async (importOriginal) => {
    vi.stubEnv('VITE_API_BASE', 'https://example.test');
    const actual = await importOriginal();
    return { ...actual, authApi: { ...actual.authApi, register: vi.fn() } };
});
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: vi.fn() }));
const login = vi.fn();
const credentials = { username: 'test-user', password: 'password123' };
const registration = { email: 'test@example.test', ...credentials };
function Destination() { const location = useLocation(); const action = useNavigationType(); return <p>Destination {location.pathname} ({action})</p>; }
function mount(path = '/login', state) {
    return render(<MemoryRouter initialEntries={[{ pathname: path, state }]}><Routes>
    <Route path="/login" element={<LoginPage />}/><Route path="/signup" element={<SignUpPage />}/>
    <Route path="*" element={<Destination />}/>
    </Routes></MemoryRouter>);
}
// A real MemoryRouter checks both navigation and history replacement. For
// signup's destination /login, mountSignup uses the probe instead of LoginPage.
function mountSignup() {
    return render(<MemoryRouter initialEntries={['/signup']}><Routes>
    <Route path="/signup" element={<SignUpPage />}/><Route path="*" element={<Destination />}/>
    </Routes></MemoryRouter>);
}
function fill(values) { for (const [key, value] of Object.entries(values))
    fireEvent.change(screen.getByLabelText(key[0].toUpperCase() + key.slice(1)), { target: { value } }); }
const button = name => screen.getByRole('button', { name, exact: true });
function submit(name) { fireEvent.click(button(name)); }
beforeEach(() => { vi.resetAllMocks(); useAuth.mockReturnValue({ login }); login.mockResolvedValue({}); authApi.register.mockResolvedValue({}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
afterAll(() => vi.unstubAllEnvs());
describe('login form', () => {
    test.each([[undefined, '/home'], [{ from: { pathname: '/library' } }, '/library'], [{ from: {} }, '/home'], [{ from: { pathname: '' } }, '/home']])('successful login navigates to %s state, destination %s', async (state, destination) => {
        mount('/login', state);
        fill(credentials);
        submit('Login');
        expect(login).toHaveBeenCalledTimes(1);
        expect(login).toHaveBeenCalledWith(credentials);
        expect(await screen.findByText(`Destination ${destination} (REPLACE)`)).toBeTruthy();
    });
    test('pending login disables submit; a second click cannot send another request', async () => {
        const pending = controlledRequest();
        login.mockReturnValueOnce(pending.promise);
        mount();
        fill(credentials);
        submit('Login');
        const loading = button('Logging in...');
        expect(loading.disabled).toBe(true);
        fireEvent.click(loading);
        expect(login).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(/Destination/)).toBeNull();
        await respond(pending, {});
        expect(screen.getByText('Destination /home (REPLACE)')).toBeTruthy();
    });
    test.each([[new ApiError('Incorrect credentials', 401, {}), 'Incorrect credentials'], [new Error('offline'), 'Unable to reach the server.']])('handles failed login and restores enabled form (%j)', async (error, message) => {
        login.mockRejectedValueOnce(error);
        mount();
        fill(credentials);
        submit('Login');
        expect((await screen.findByRole('alert')).textContent).toBe(message);
        expect(button('Login').disabled).toBe(false);
        expect(screen.queryByText(/Destination/)).toBeNull();
    });
    test('retry clears previous error immediately and submits the edited credentials', async () => {
        const pending = controlledRequest();
        login.mockRejectedValueOnce(new ApiError('Bad login', 401, {})).mockReturnValueOnce(pending.promise);
        mount();
        fill(credentials);
        submit('Login');
        await screen.findByRole('alert');
        fill({ password: 'new-password' });
        submit('Login');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(login).toHaveBeenLastCalledWith({ ...credentials, password: 'new-password' });
        await respond(pending, {});
        expect(screen.getByText('Destination /home (REPLACE)')).toBeTruthy();
    });
    // A button click triggers browser constraint validation. fireEvent.submit
    // would bypass it and is therefore deliberately not used in these tests.
    test.each([{ username: '', password: '' }, { username: 'test-user', password: '' }, { username: '', password: 'password123' }])('required fields block login %j', values => {
        mount();
        fill(values);
        submit('Login');
        expect(login).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Username').closest('form').checkValidity()).toBe(false);
    });
    test('passkey placeholder does not submit credentials', () => {
        const alert = vi.spyOn(window, 'alert').mockImplementation(() => { });
        mount();
        fill(credentials);
        submit('Use passkey');
        expect(alert).toHaveBeenCalledWith('Passkey login has not been connected yet.');
        expect(login).not.toHaveBeenCalled();
    });
    test('signup navigation is available without submitting an empty login', () => {
        mount();
        submit("Don't have an account?");
        expect(screen.getByRole('heading', { name: 'Become a Couch Potato' })).toBeTruthy();
        expect(login).not.toHaveBeenCalled();
    });
});
describe('signup form', () => {
    test('valid signup sends all three fields and replaces history with login', async () => {
        mountSignup();
        fill(registration);
        submit('Sign up');
        expect(authApi.register).toHaveBeenCalledWith(registration);
        expect(authApi.register).toHaveBeenCalledTimes(1);
        expect(await screen.findByText('Destination /login (REPLACE)')).toBeTruthy();
    });
    test.each([
        [new ApiError('Username is already registered', 409, {}), 'Username is already registered'],
        [new ApiError('Email is already registered', 409, {}), 'Email is already registered'],
        [new ApiError('Password must be at least 8 characters', 400, {}), 'Password must be at least 8 characters'],
        [new Error('network down'), 'Unable to register.']
    ])('displays registration errors without navigating (%j)', async (error, message) => {
        authApi.register.mockRejectedValueOnce(error);
        mountSignup();
        fill(registration);
        submit('Sign up');
        expect((await screen.findByRole('alert')).textContent).toBe(message);
        expect(screen.queryByText(/Destination/)).toBeNull();
        // Failed registration must restore the submit button for a retry.
        expect(button('Sign up').disabled).toBe(false);
    });
    test('error cleared when retry starts, successful retry uses updated form', async () => {
        const pending = controlledRequest();
        authApi.register.mockRejectedValueOnce(new ApiError('Duplicate', 409, {})).mockReturnValueOnce(pending.promise);
        mountSignup();
        fill(registration);
        submit('Sign up');
        await screen.findByRole('alert');
        fill({ username: 'new-user', email: 'new@example.test' });
        submit('Sign up');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(authApi.register).toHaveBeenLastCalledWith({ ...registration, username: 'new-user', email: 'new@example.test' });
        await respond(pending, {});
        expect(screen.getByText('Destination /login (REPLACE)')).toBeTruthy();
    });
    test.each([{ email: '' }, { username: '' }, { password: '' }, { email: 'not-an-email' }])('invalid or missing signup field %j prevents submission', overrides => {
        mountSignup();
        fill({ ...registration, ...overrides });
        submit('Sign up');
        expect(authApi.register).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Email').closest('form').checkValidity()).toBe(false);
    });
    test('password input declares minimum length and appropriate input type', () => {
        mountSignup();
        const password = screen.getByLabelText('Password');
        expect(password.minLength).toBe(8);
        expect(password.type).toBe('password');
        // jsdom does not reliably implement the browser's user-entered
        // minlength validity algorithm. Actual rejection of a short password
        // is tested via the backend response above and backend auth tests.
    });
    test('exactly eight characters is submitted successfully', async () => {
        mountSignup();
        fill({ ...registration, password: '12345678' });
        submit('Sign up');
        expect(authApi.register).toHaveBeenCalledWith({ ...registration, password: '12345678' });
        expect(await screen.findByText('Destination /login (REPLACE)')).toBeTruthy();
    });
    test('pending request does not navigate before server response', async () => {
        const pending = controlledRequest();
        authApi.register.mockReturnValueOnce(pending.promise);
        mountSignup();
        fill(registration);
        submit('Sign up');
        expect(screen.queryByText(/Destination/)).toBeNull();
        await fail(pending, new Error('offline'));
        expect(screen.getByRole('alert').textContent).toBe('Unable to register.');
    });
    test('login navigation is available without submitting an empty signup', () => {
        mountSignup();
        submit('Already have an account?');
        expect(screen.getByText('Destination /login (PUSH)')).toBeTruthy();
        expect(authApi.register).not.toHaveBeenCalled();
    });
    // Hold the registration request open so we can inspect the pending state
    // without relying on network timing or arbitrary delays.
    test('disables registration submit while its API request is pending', async () => {
        const pending = controlledRequest();
        authApi.register.mockReturnValueOnce(pending.promise);
        mountSignup();
        fill(registration);
        submit('Sign up');

        const loading = button('Signing up...');
        expect(loading.disabled).toBe(true);
        expect(authApi.register).toHaveBeenCalledTimes(1);
        expect(authApi.register).toHaveBeenCalledWith(registration);
        expect(screen.queryByText(/Destination/)).toBeNull();

        // A disabled submit button cannot send another registration request.
        fireEvent.click(loading);
        expect(authApi.register).toHaveBeenCalledTimes(1);

        // Explicitly submit the form as well to exercise the early-return
        // guard inside submit(), independently of the disabled button.
        fireEvent.submit(screen.getByLabelText('Email').closest('form'));
        expect(authApi.register).toHaveBeenCalledTimes(1);

        await respond(pending, {});
        expect(screen.getByText('Destination /login (REPLACE)')).toBeTruthy();
    });

    test('failed pending registration re-enables submit and permits a retry', async () => {
        const pending = controlledRequest();
        authApi.register.mockReturnValueOnce(pending.promise);
        mountSignup();
        fill(registration);
        submit('Sign up');
        expect(button('Signing up...').disabled).toBe(true);

        // Reject the first request and check that finally restores the form.
        await fail(pending, new Error('offline'));
        expect(screen.getByRole('alert').textContent).toBe('Unable to register.');
        expect(button('Sign up').disabled).toBe(false);
        expect(screen.queryByText(/Destination/)).toBeNull();

        // The default mock resolves, so a second attempt should succeed.
        submit('Sign up');
        expect(authApi.register).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(await screen.findByText('Destination /login (REPLACE)')).toBeTruthy();
    });
});

describe('authentication navigation buttons', () => {
    // Fill every required field. Otherwise browser validation could block an
    // accidental submit and hide the original invalid button-type bug.
    test('login-to-signup button cannot submit a filled login form', () => {
        mount();
        fill(credentials);
        const navigation = button("Don't have an account?");
        expect(navigation.closest('form').checkValidity()).toBe(true);
        // Check the native DOM property: an invalid type such as "btn"
        // resolves to "submit", even if navigation happens to mask the bug.
        expect(navigation.type).toBe('button');
        fireEvent.click(navigation);
        expect(screen.getByRole('heading', { name: 'Become a Couch Potato' })).toBeTruthy();
        expect(login).not.toHaveBeenCalled();
        expect(authApi.register).not.toHaveBeenCalled();
    });

    test('signup-to-login button cannot submit a filled registration form', () => {
        mountSignup();
        fill(registration);
        const navigation = button('Already have an account?');
        expect(navigation.closest('form').checkValidity()).toBe(true);
        expect(navigation.type).toBe('button');
        fireEvent.click(navigation);
        expect(screen.getByText('Destination /login (PUSH)')).toBeTruthy();
        expect(authApi.register).not.toHaveBeenCalled();
        expect(login).not.toHaveBeenCalled();
    });
});
