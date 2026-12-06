// @vitest-environment jsdom

import {afterEach, expect, test, vi} from "vitest";
import {render, screen, cleanup} from "@testing-library/react";
import {MemoryRouter, Routes, Route} from "react-router-dom";

import {RequireAuth} from "../src/components/RouteGuards";
import {useAuth} from "../src/context/AuthContext";

// Simulate authentication without contacting the backend.
vi.mock("../src/context/AuthContext", () => ({
    useAuth: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function renderProtectedRoute() {
    return render(
        <MemoryRouter initialEntries={["/protected"]}>
            <Routes>
                <Route path="/login" element={<p>Login page</p>} />

                <Route element={<RequireAuth />}>
                    <Route
                        path="/protected"
                        element={<p>Protected content</p>}
                    />
                </Route>
            </Routes>
        </MemoryRouter>
    );
}

test("Unauthenticated users are redirected to login", async () => {
    useAuth.mockReturnValue({
        authenticated: false,
        loading: false
    });

    renderProtectedRoute();

    expect(await screen.findByText("Login page")).toBeTruthy();
    expect(screen.queryByText("Protected content")).toBeNull();
});

test("Authenticated users can access protected routes", () => {
    useAuth.mockReturnValue({
        authenticated: true,
        loading: false
    });

    renderProtectedRoute();

    expect(screen.getByText("Protected content")).toBeTruthy();
});
