import {beforeEach, afterEach, expect, test, vi} from "vitest";

let tmdbRequest;
let fetchMock;

beforeEach(async () => {
    vi.resetModules();

    // Use a dummy backend address instead of the real server.
    vi.stubEnv("VITE_API_BASE", "https://example.com/");

    // Prevent actual network requests.
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    // Import after setting the environment variable.
    ({tmdbRequest} = await import("../src/api/tmdbClient.js"));
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

test("TMDB requests use the configured backend URL", async () => {
    fetchMock.mockResolvedValue(
        new Response(JSON.stringify({results: []}))
    );

    await tmdbRequest("search/movie");

    expect(fetchMock).toHaveBeenCalledWith(
        "https://example.com/api/tmdb/search/movie",
        expect.objectContaining({
            credentials: "include"
        })
    );
});

test("TMDB requests correctly handle query parameters", async () => {
    fetchMock.mockResolvedValue(
        new Response(JSON.stringify({results: []}))
    );

    await tmdbRequest("search/movie", {
        query: "Star Wars",
        page: 2,
        unused: "",
        missing: null
    });

    const url = new URL(fetchMock.mock.calls[0][0]);

    expect(url.searchParams.get("query")).toBe("Star Wars");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.has("unused")).toBe(false);
    expect(url.searchParams.has("missing")).toBe(false);
});

test("TMDB requests report backend errors", async () => {
    fetchMock.mockResolvedValue(
        new Response(
            JSON.stringify({error: "Too many requests"}),
            {
                status: 429,
                headers: {"Retry-After": "60"}
            }
        )
    );

    await expect(tmdbRequest("search/movie")).rejects.toMatchObject({
        message: "Too many requests",
        status: 429,
        retryAfter: "60"
    });
});
