import * as fs from "fs";
import * as path from "path";
import * as vm from "vm";

interface FetchRequest {
    method: string;
    url: string;
    mode?: string | undefined;
}

interface MockResponse {
    ok: boolean;
    status?: number | undefined;
    body?: string | undefined;
    clone: () => MockResponse;
}

interface FetchEvent {
    request: FetchRequest;
    respondWith: (response: Promise<unknown>) => void;
}

interface InstallEvent {
    waitUntil: (promise: Promise<unknown>) => void;
}

type FetchListener = (event: FetchEvent) => void;
type InstallListener = (event: InstallEvent) => void;

class MockRequest {
    public readonly url: string;
    public readonly cache: string | undefined;

    constructor(url: string, init?: { cache?: string }) {
        this.url = url;
        this.cache = init?.cache;
    }
}

function makeResponse(init: { ok: boolean; status?: number; body?: string }): MockResponse {
    const response: MockResponse = {
        ok: init.ok,
        status: init.status,
        body: init.body,
        clone: () => makeResponse(init),
    };
    return response;
}

interface HarnessOptions {
    fetchImpl?: (request: unknown) => Promise<MockResponse>;
    /** What this version has saved. */
    cachedResponses?: Record<string, MockResponse>;
    /** What the version before saved. */
    earlierResponses?: Record<string, MockResponse>;
    /** The names of every version's cache, oldest first. */
    cacheNames?: string[];
}

interface ServiceWorkerHarness {
    cacheMatches: unknown[];
    cachePuts: Array<{ key: unknown; response: MockResponse }>;
    deletedCaches: string[];
    fetched: unknown[];
    skipWaitingCalled: () => boolean;
    dispatch: (method: string, url: string, mode?: string) => Promise<unknown> | null;
    dispatchInstall: () => Promise<unknown>;
    dispatchActivate: () => Promise<unknown>;
}

function loadServiceWorker(options: HarnessOptions = {}): ServiceWorkerHarness {
    const source = fs.readFileSync(path.resolve(__dirname, "../../sw.js"), "utf8");
    const cacheMatches: unknown[] = [];
    const cachePuts: Array<{ key: unknown; response: MockResponse }> = [];
    const deletedCaches: string[] = [];
    const fetched: unknown[] = [];
    let skipWaitingCalled = false;
    const listenerState: {
        fetchListener: FetchListener | null;
        installListener: InstallListener | null;
        activateListener: InstallListener | null;
    } = { fetchListener: null, installListener: null, activateListener: null };

    const cachedResponses = options.cachedResponses ?? {};
    const fetchImpl = options.fetchImpl ?? (() => Promise.resolve(makeResponse({ ok: true, status: 200 })));

    const sandbox = {
        URL,
        Request: MockRequest,
        self: {
            location: { origin: "https://game.example" },
            addEventListener(type: string, listener: unknown) {
                if (type === "fetch") {
                    listenerState.fetchListener = listener as FetchListener;
                } else if (type === "install") {
                    listenerState.installListener = listener as InstallListener;
                } else if (type === "activate") {
                    listenerState.activateListener = listener as InstallListener;
                }
            },
            skipWaiting: () => {
                skipWaitingCalled = true;
            },
            clients: { claim: () => undefined },
        },
        caches: {
            open: () =>
                Promise.resolve({
                    addAll: () => Promise.resolve(),
                    put: (key: unknown, response: MockResponse) => {
                        cachePuts.push({ key, response });
                        return Promise.resolve();
                    },
                }),
            keys: () => Promise.resolve(options.cacheNames ?? []),
            delete: (name: string) => {
                deletedCaches.push(name);
                return Promise.resolve(true);
            },
            match: (request: unknown, { cacheName }: { cacheName?: string } = {}) => {
                cacheMatches.push(request);
                const url = typeof request === "string" ? request : (request as FetchRequest).url;
                // Without a name, the oldest cache answers first.
                const saved = { ...cachedResponses, ...(cacheName === undefined ? options.earlierResponses : {}) };
                return Promise.resolve(saved[url]);
            },
        },
        fetch: (request: unknown) => {
            fetched.push(request);
            return fetchImpl(request);
        },
    };
    vm.runInNewContext(source, sandbox);
    if (listenerState.fetchListener === null) {
        throw new Error("Service worker did not register a fetch listener");
    }
    if (listenerState.installListener === null) {
        throw new Error("Service worker did not register an install listener");
    }
    const fetchListener = listenerState.fetchListener;
    const installListener = listenerState.installListener;
    const activateListener = listenerState.activateListener;

    return {
        cacheMatches,
        cachePuts,
        deletedCaches,
        fetched,
        skipWaitingCalled: () => skipWaitingCalled,
        dispatch(method, url, mode) {
            const responseState: { promise: Promise<unknown> | null } = { promise: null };
            fetchListener({
                request: { method, url, mode },
                respondWith: (promise) => {
                    responseState.promise = promise;
                },
            });
            return responseState.promise;
        },
        dispatchInstall() {
            const waitState: { promise: Promise<unknown> | null } = { promise: null };
            installListener({
                waitUntil: (promise) => {
                    waitState.promise = promise;
                },
            });
            if (waitState.promise === null) {
                throw new Error("Service worker install listener did not call waitUntil");
            }
            return waitState.promise;
        },
        dispatchActivate() {
            const waits: Promise<unknown>[] = [];
            activateListener?.({ waitUntil: (promise) => waits.push(promise) });
            return Promise.all(waits);
        },
    };
}

describe("service worker fetch bypass", () => {
    it.each([
        ["GET", "https://game.example/api/session"],
        ["GET", "https://game.example/api/recovery/redeem"],
        ["GET", "https://game.example/ws"],
        ["GET", "https://game.example/ws/socket"],
        ["GET", "https://game.example/mp/api/session"],
        ["GET", "https://game.example/mp/api/recovery/redeem"],
        ["GET", "https://game.example/mp/ws"],
        ["GET", "https://game.example/mp/ws/socket"],
        ["POST", "https://game.example/api/session"],
        ["PUT", "https://game.example/bundle.js"],
        ["GET", "https://other.example/api/session"],
        ["GET", "https://other.example/bundle.js"],
        ["GET", "https://game.example:8443/bundle.js"],
    ])("does not intercept %s %s", (method, url) => {
        const serviceWorker = loadServiceWorker();

        expect(serviceWorker.dispatch(method, url)).toBeNull();
        expect(serviceWorker.cacheMatches).toHaveLength(0);
        expect(serviceWorker.fetched).toHaveLength(0);
    });

    it("still intercepts same-origin GET app requests cache-first", async () => {
        const serviceWorker = loadServiceWorker();

        const response = serviceWorker.dispatch("GET", "https://game.example/bundle.js");

        expect(response).not.toBeNull();
        await response;
        expect(serviceWorker.cacheMatches).not.toHaveLength(0);
        expect(serviceWorker.fetched).toHaveLength(1);
        expect(serviceWorker.cachePuts).toHaveLength(0);
    });

    it("still intercepts app assets served from a site subpath", async () => {
        const serviceWorker = loadServiceWorker();

        const response = serviceWorker.dispatch("GET", "https://game.example/mp/bundle.js");

        expect(response).not.toBeNull();
        await response;
        expect(serviceWorker.cacheMatches).not.toHaveLength(0);
    });
});

describe("service worker versioning and network-first HTML", () => {
    it("fetches app shell entries with cache reload on install and caches ok responses", async () => {
        const serviceWorker = loadServiceWorker();

        await serviceWorker.dispatchInstall();

        expect(serviceWorker.fetched.length).toBeGreaterThan(0);
        for (const req of serviceWorker.fetched) {
            expect(req).toBeInstanceOf(MockRequest);
            expect((req as MockRequest).cache).toBe("reload");
        }
        expect(serviceWorker.cachePuts).toHaveLength(serviceWorker.fetched.length);
        expect(serviceWorker.skipWaitingCalled()).toBe(true);
    });

    it("rejects install and caches nothing when an app shell response is 401", async () => {
        const serviceWorker = loadServiceWorker({
            fetchImpl: () => Promise.resolve(makeResponse({ ok: false, status: 401 })),
        });

        await expect(serviceWorker.dispatchInstall()).rejects.toThrow("401");
        expect(serviceWorker.cachePuts).toHaveLength(0);
        expect(serviceWorker.skipWaitingCalled()).toBe(false);
    });

    it("keeps the version before this one, for a page that still runs it", async () => {
        const serviceWorker = loadServiceWorker({
            cacheNames: ["ds-blackjack-1", "ds-blackjack-2", "ds-blackjack-__BUILD_ID__"],
        });

        await serviceWorker.dispatchActivate();

        expect(serviceWorker.deletedCaches).toEqual(["ds-blackjack-1"]);
    });

    it("prefers this version's files, and finds those only the version before had", async () => {
        const url = (name: string) => `https://game.example/${name}`;
        const file = (body: string) => makeResponse({ ok: true, status: 200, body });
        const serviceWorker = loadServiceWorker({
            cachedResponses: { [url("bundle.js")]: file("new") },
            earlierResponses: { [url("bundle.js")]: file("old"), [url("game-slots.1.js")]: file("old slots") },
        });
        const read = async (name: string) => ((await serviceWorker.dispatch("GET", url(name))) as MockResponse).body;

        expect(await read("bundle.js")).toBe("new");
        expect(await read("game-slots.1.js")).toBe("old slots");
        expect(serviceWorker.fetched).toHaveLength(0);
    });

    it("serves navigation requests network-first and updates cached index.html on 200 OK", async () => {
        const cachedIndex = makeResponse({ ok: true, status: 200, body: "old" });
        const freshIndex = makeResponse({ ok: true, status: 200, body: "new" });
        const serviceWorker = loadServiceWorker({
            cachedResponses: { "./index.html": cachedIndex },
            fetchImpl: () => Promise.resolve(freshIndex),
        });

        const responsePromise = serviceWorker.dispatch("GET", "https://game.example/", "navigate");

        expect(responsePromise).not.toBeNull();
        const response = (await responsePromise) as MockResponse;
        expect(response.body).toBe("new");
        expect(serviceWorker.fetched).toHaveLength(1);
        expect(serviceWorker.cacheMatches).toHaveLength(0);
        expect(serviceWorker.cachePuts).toHaveLength(1);
        expect(serviceWorker.cachePuts[0].key).toBe("./index.html");
        expect(serviceWorker.cachePuts[0].response.body).toBe("new");
    });

    it("serves index.html requests network-first and updates cache on 200 OK", async () => {
        const freshIndex = makeResponse({ ok: true, status: 200, body: "fresh-meta" });
        const serviceWorker = loadServiceWorker({
            fetchImpl: () => Promise.resolve(freshIndex),
        });

        const response = (await serviceWorker.dispatch("GET", "https://game.example/index.html")) as MockResponse;

        expect(response.body).toBe("fresh-meta");
        expect(serviceWorker.cachePuts).toHaveLength(1);
        expect(serviceWorker.cachePuts[0].key).toBe("./index.html");
    });

    it("falls back to cached index.html when offline", async () => {
        const cachedIndex = makeResponse({ ok: true, status: 200, body: "offline-html" });
        const serviceWorker = loadServiceWorker({
            cachedResponses: { "./index.html": cachedIndex },
            fetchImpl: () => Promise.reject(new TypeError("Failed to fetch")),
        });

        const response = (await serviceWorker.dispatch("GET", "https://game.example/", "navigate")) as MockResponse;

        expect(response.body).toBe("offline-html");
        expect(serviceWorker.cacheMatches).toContain("./index.html");
        expect(serviceWorker.cachePuts).toHaveLength(0);
    });

    it("returns a 401 navigation response without caching it", async () => {
        const cachedIndex = makeResponse({ ok: true, status: 200, body: "cached-html" });
        const unauthorized = makeResponse({ ok: false, status: 401, body: "auth required" });
        const serviceWorker = loadServiceWorker({
            cachedResponses: { "./index.html": cachedIndex },
            fetchImpl: () => Promise.resolve(unauthorized),
        });

        const response = (await serviceWorker.dispatch("GET", "https://game.example/", "navigate")) as MockResponse;

        expect(response.status).toBe(401);
        expect(serviceWorker.cachePuts).toHaveLength(0);
        expect(serviceWorker.cacheMatches).toHaveLength(0);
    });
});
