import { buildWebSocketUrl, getMultiplayerServiceUrl, resolveMultiplayerServiceUrl } from "../ClientConfig";

function withDocumentMeta(content: string | null, run: () => void): void {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
    const metaTag = content === null ? null : { getAttribute: () => content };
    Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: { querySelector: () => metaTag },
    });
    try {
        run();
    } finally {
        if (originalDescriptor) {
            Object.defineProperty(globalThis, "document", originalDescriptor);
        } else {
            delete (globalThis as { document?: unknown }).document;
        }
    }
}

function withMultiplayerEnv(value: string | undefined, run: () => void): void {
    const originalValue = process.env.DSB_MULTIPLAYER_URL;
    if (value === undefined) {
        delete process.env.DSB_MULTIPLAYER_URL;
    } else {
        process.env.DSB_MULTIPLAYER_URL = value;
    }
    try {
        run();
    } finally {
        if (originalValue === undefined) {
            delete process.env.DSB_MULTIPLAYER_URL;
        } else {
            process.env.DSB_MULTIPLAYER_URL = originalValue;
        }
    }
}

describe("resolveMultiplayerServiceUrl", () => {
    it("returns null when both meta and env are empty", () => {
        expect(resolveMultiplayerServiceUrl()).toBeNull();
        expect(resolveMultiplayerServiceUrl(null)).toBeNull();
        expect(resolveMultiplayerServiceUrl("", "")).toBeNull();
        expect(resolveMultiplayerServiceUrl("   \t\n", "   ")).toBeNull();
    });

    it("falls back to env when meta content is empty", () => {
        expect(resolveMultiplayerServiceUrl("", "/env")).toBe("/env");
        expect(resolveMultiplayerServiceUrl("   ", " https://env.example/mp/ ")).toBe("https://env.example/mp");
    });

    it("lets non-empty meta content override the env fallback", () => {
        expect(resolveMultiplayerServiceUrl("/mp", "https://env.example")).toBe("/mp");
        expect(resolveMultiplayerServiceUrl("https://meta.example/mp", "/env")).toBe("https://meta.example/mp");
    });

    it("preserves root / as a valid enabled service", () => {
        expect(resolveMultiplayerServiceUrl("/")).toBe("/");
        expect(resolveMultiplayerServiceUrl("  /  ", "")).toBe("/");
        expect(resolveMultiplayerServiceUrl("https://example.com/")).toBe("https://example.com");
    });

    it("trims whitespace and strips trailing slashes", () => {
        expect(resolveMultiplayerServiceUrl("  /mp/  ")).toBe("/mp");
        expect(resolveMultiplayerServiceUrl("/mp///")).toBe("/mp");
        expect(resolveMultiplayerServiceUrl(" https://example.com/mp/ ")).toBe("https://example.com/mp");
        expect(resolveMultiplayerServiceUrl("http://127.0.0.1:3001/")).toBe("http://127.0.0.1:3001");
    });

    it.each([
        "//evil.example",
        "///evil.example",
        "/\\evil.example",
        "/mp/../secret",
        "/mp/./x",
        "/mp/%2e%2e/secret",
        "/mp/%2fsecret",
        "/mp/%zz",
        "/mp?foo=1",
        "/mp#fragment",
        "/mp with space",
        "mp",
        ".",
        "ftp://example.com",
        "javascript:alert(1)",
        "ws://example.com",
        "wss://example.com",
        "https:/example.com",
        "https:///example.com",
        "https://",
        "http://[::1",
        "https://user:pass@example.com",
        "https://example.com/mp?x=1",
        "https://example.com/mp#x",
        "https://example.com/a/../b",
        "https://example.com\\evil",
    ])("rejects unsafe or malformed value %p", (value) => {
        expect(resolveMultiplayerServiceUrl(value)).toBeNull();
        expect(resolveMultiplayerServiceUrl(value, "/fallback")).toBeNull();
    });
});

describe("buildWebSocketUrl", () => {
    it("derives /ws from root on https and http page origins", () => {
        expect(buildWebSocketUrl("/", "https://game.example")).toBe("wss://game.example/ws");
        expect(buildWebSocketUrl("/", "http://localhost:5555")).toBe("ws://localhost:5555/ws");
    });

    it("places /ws under a same-origin base path", () => {
        expect(buildWebSocketUrl("/mp", "https://game.example")).toBe("wss://game.example/mp/ws");
        expect(buildWebSocketUrl("/mp/", "http://localhost:5555")).toBe("ws://localhost:5555/mp/ws");
    });

    it("maps absolute http and https service URLs to ws and wss", () => {
        expect(buildWebSocketUrl("http://127.0.0.1:3001/", "https://game.example")).toBe("ws://127.0.0.1:3001/ws");
        expect(buildWebSocketUrl("https://service.example/mp", "http://game.example")).toBe(
            "wss://service.example/mp/ws",
        );
    });

    it("rejects invalid service URLs and page origins", () => {
        expect(() => buildWebSocketUrl("//evil.example", "https://game.example")).toThrow(TypeError);
        expect(() => buildWebSocketUrl("ftp://example.com", "https://game.example")).toThrow(TypeError);
        // Node's URL constructor can throw a TypeError from outside the Jest VM.
        expect(() => buildWebSocketUrl("/mp", "not a url")).toThrow(expect.objectContaining({ name: "TypeError" }));
        expect(() => buildWebSocketUrl("/mp", "ftp://game.example")).toThrow(TypeError);
    });
});

describe("getMultiplayerServiceUrl", () => {
    it("reads the meta tag in the browser and lets it override env", () => {
        withMultiplayerEnv("https://env.example/mp", () => {
            withDocumentMeta("/meta/", () => {
                expect(getMultiplayerServiceUrl()).toBe("/meta");
            });
        });
    });

    it("falls back to the build-time env when meta is missing or empty", () => {
        withMultiplayerEnv(" https://env.example/mp/ ", () => {
            withDocumentMeta("", () => {
                expect(getMultiplayerServiceUrl()).toBe("https://env.example/mp");
            });
            withDocumentMeta(null, () => {
                expect(getMultiplayerServiceUrl()).toBe("https://env.example/mp");
            });
        });
    });

    it("returns null when no meta and no env are configured", () => {
        withMultiplayerEnv(undefined, () => {
            withDocumentMeta("", () => {
                expect(getMultiplayerServiceUrl()).toBeNull();
            });
        });
    });

    it("reads the env fallback when document is unavailable", () => {
        withMultiplayerEnv("/env/", () => {
            expect(getMultiplayerServiceUrl()).toBe("/env");
        });
    });
});
