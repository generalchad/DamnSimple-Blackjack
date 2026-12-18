import * as fs from "fs";
import * as path from "path";
import * as vm from "vm";

interface FetchRequest {
    method: string;
    url: string;
}

interface FetchEvent {
    request: FetchRequest;
    respondWith: (response: Promise<unknown>) => void;
}

type FetchListener = (event: FetchEvent) => void;

interface ServiceWorkerHarness {
    cacheMatches: unknown[];
    fetched: unknown[];
    dispatch: (method: string, url: string) => Promise<unknown> | null;
}

function loadServiceWorker(): ServiceWorkerHarness {
    const source = fs.readFileSync(path.resolve(__dirname, "../../sw.js"), "utf8");
    const cacheMatches: unknown[] = [];
    const fetched: unknown[] = [];
    const listenerState: { fetchListener: FetchListener | null } = { fetchListener: null };

    const sandbox = {
        URL,
        self: {
            location: { origin: "https://game.example" },
            addEventListener(type: string, listener: unknown) {
                if (type === "fetch") {
                    listenerState.fetchListener = listener as FetchListener;
                }
            },
            skipWaiting: () => undefined,
            clients: { claim: () => undefined },
        },
        caches: {
            open: () => Promise.resolve({ addAll: () => Promise.resolve() }),
            keys: () => Promise.resolve([]),
            delete: () => Promise.resolve(true),
            match: (request: unknown) => {
                cacheMatches.push(request);
                return Promise.resolve(undefined);
            },
        },
        fetch: (request: unknown) => {
            fetched.push(request);
            return Promise.resolve({ ok: true });
        },
    };
    vm.runInNewContext(source, sandbox);
    if (listenerState.fetchListener === null) {
        throw new Error("Service worker did not register a fetch listener");
    }
    const fetchListener = listenerState.fetchListener;

    return {
        cacheMatches,
        fetched,
        dispatch(method, url) {
            const responseState: { promise: Promise<unknown> | null } = { promise: null };
            fetchListener({
                request: { method, url },
                respondWith: (promise) => {
                    responseState.promise = promise;
                },
            });
            return responseState.promise;
        },
    };
}

describe("service worker fetch bypass", () => {
    it.each([
        ["GET", "https://game.example/api/session"],
        ["GET", "https://game.example/api/recovery/redeem"],
        ["GET", "https://game.example/ws"],
        ["GET", "https://game.example/ws/socket"],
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

    it("still intercepts same-origin GET app requests", async () => {
        const serviceWorker = loadServiceWorker();

        const response = serviceWorker.dispatch("GET", "https://game.example/bundle.js");

        expect(response).not.toBeNull();
        await response;
        expect(serviceWorker.cacheMatches).toHaveLength(1);
        expect(serviceWorker.fetched).toHaveLength(1);
    });
});
