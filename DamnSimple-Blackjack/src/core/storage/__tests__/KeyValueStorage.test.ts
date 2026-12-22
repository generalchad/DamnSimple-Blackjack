import { KeyValueStorage, StorageBackend } from "../KeyValueStorage";

describe("KeyValueStorage", () => {
    let store: Record<string, string>;
    let backend: StorageBackend;
    let storage: KeyValueStorage;

    beforeEach(() => {
        store = {};
        backend = {
            getItem(key: string): string | null {
                return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
            },
            setItem(key: string, value: string): void {
                store[key] = String(value);
            },
            removeItem(key: string): void {
                delete store[key];
            },
        };
        storage = new KeyValueStorage("testPrefix_", () => backend);
    });

    it("prefixes keys consistently", () => {
        expect(storage.getFullKey("score")).toBe("testPrefix_score");
        storage.setString("score", "100");
        expect(store["testPrefix_score"]).toBe("100");
    });

    it("round-trips strings and returns null when missing", () => {
        expect(storage.getString("missing")).toBeNull();
        storage.setString("name", "Dealer");
        expect(storage.getString("name")).toBe("Dealer");
    });

    it("round-trips numbers and returns null when missing or invalid", () => {
        expect(storage.getNumber("count")).toBeNull();

        storage.setNumber("count", 42);
        expect(storage.getNumber("count")).toBe(42);

        storage.setNumber("ratio", 1.5);
        expect(storage.getNumber("ratio")).toBe(1.5);

        storage.setString("badNum", "not-a-number");
        expect(storage.getNumber("badNum")).toBeNull();

        storage.setString("emptyNum", "   ");
        expect(storage.getNumber("emptyNum")).toBeNull();
    });

    it("round-trips booleans and returns null when missing or invalid", () => {
        expect(storage.getBoolean("flag")).toBeNull();

        storage.setBoolean("flag", true);
        expect(storage.getBoolean("flag")).toBe(true);

        storage.setBoolean("flag", false);
        expect(storage.getBoolean("flag")).toBe(false);

        storage.setString("flag", "not-a-bool");
        expect(storage.getBoolean("flag")).toBeNull();
    });

    it("round-trips JSON payloads and returns null when missing or malformed", () => {
        expect(storage.getJSON<{ a: number }>("payload")).toBeNull();

        const data = { a: 1, b: ["x", "y"] };
        storage.setJSON("payload", data);
        expect(storage.getJSON<typeof data>("payload")).toEqual(data);

        storage.setString("payload", "{invalid-json");
        expect(storage.getJSON("payload")).toBeNull();
    });

    it("removes single and multiple keys", () => {
        storage.setString("k1", "v1");
        storage.setString("k2", "v2");
        storage.setString("k3", "v3");

        storage.remove("k1");
        expect(storage.getString("k1")).toBeNull();
        expect(storage.getString("k2")).toBe("v2");

        storage.removeKeys(["k2", "k3"]);
        expect(storage.getString("k2")).toBeNull();
        expect(storage.getString("k3")).toBeNull();
    });

    describe("default backend", () => {
        const originals = (["localStorage", "window"] as const).map(
            (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
        );
        const readGetter = jest.fn(() => backend);

        const define = (name: string, descriptor: PropertyDescriptor): void => {
            Object.defineProperty(globalThis, name, { ...descriptor, configurable: true });
        };

        beforeEach(() => {
            readGetter.mockClear();
            define("localStorage", { get: readGetter });
        });

        afterEach(() => {
            for (const [name, descriptor] of originals) {
                Reflect.deleteProperty(globalThis, name);
                if (descriptor) {
                    Object.defineProperty(globalThis, name, descriptor);
                }
            }
        });

        it("leaves the localStorage getter alone outside a page, because reading it makes Node warn", () => {
            new KeyValueStorage("testPrefix_").setString("score", "100");

            expect(new KeyValueStorage("testPrefix_").getString("score")).toBeNull();
            expect(readGetter).not.toHaveBeenCalled();
        });

        it("uses localStorage in a page", () => {
            define("window", { value: globalThis });

            new KeyValueStorage("testPrefix_").setString("score", "100");

            expect(store["testPrefix_score"]).toBe("100");
        });

        it("uses a localStorage that a test put in place as a plain value", () => {
            define("localStorage", { value: backend });

            new KeyValueStorage("testPrefix_").setString("score", "100");

            expect(store["testPrefix_score"]).toBe("100");
        });
    });

    it("gracefully handles an unavailable backend", () => {
        const disconnected = new KeyValueStorage("none_", () => undefined);
        expect(() => {
            disconnected.setString("a", "1");
            disconnected.setNumber("b", 2);
            disconnected.setBoolean("c", true);
            disconnected.setJSON("d", { x: 1 });
            disconnected.remove("a");
            disconnected.removeKeys(["b", "c"]);
        }).not.toThrow();

        expect(disconnected.getString("a")).toBeNull();
        expect(disconnected.getNumber("b")).toBeNull();
        expect(disconnected.getBoolean("c")).toBeNull();
        expect(disconnected.getJSON("d")).toBeNull();
    });
});
