export interface StorageBackend {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/**
 * The page's `localStorage`, or nothing outside a browser.
 * Node defines `localStorage` as a getter that warns when read without `--localstorage-file`,
 * so outside a page this reads it only when a test has replaced the getter with a plain value.
 */
function findLocalStorage(): StorageBackend | undefined {
    const isPage = typeof window !== "undefined";
    const isStubbed = Object.getOwnPropertyDescriptor(globalThis, "localStorage")?.value !== undefined;
    return isPage || isStubbed ? globalThis.localStorage : undefined;
}

/**
 * Prefix-scoped key-value storage wrapper over a minimal {@link StorageBackend}.
 * Resolves the underlying backend dynamically at call time so it can be
 * instantiated in Node environments or before `localStorage` is stubbed in tests.
 */
export class KeyValueStorage {
    private readonly prefix: string;
    private readonly backendProvider: () => StorageBackend | undefined;

    public constructor(prefix: string, backendProvider: () => StorageBackend | undefined = findLocalStorage) {
        this.prefix = prefix;
        this.backendProvider = backendProvider;
    }

    private getBackend(): StorageBackend | undefined {
        return this.backendProvider();
    }

    public getFullKey(key: string): string {
        return `${this.prefix}${key}`;
    }

    public getString(key: string): string | null {
        const backend = this.getBackend();
        if (!backend) {
            return null;
        }
        return backend.getItem(this.getFullKey(key));
    }

    public setString(key: string, value: string): void {
        const backend = this.getBackend();
        if (!backend) {
            return;
        }
        backend.setItem(this.getFullKey(key), value);
    }

    public getNumber(key: string): number | null {
        const raw = this.getString(key);
        if (raw === null || raw.trim() === "") {
            return null;
        }
        const parsed = Number(raw);
        return Number.isFinite(parsed) ? parsed : null;
    }

    public setNumber(key: string, value: number): void {
        this.setString(key, value.toString());
    }

    public getBoolean(key: string): boolean | null {
        const raw = this.getString(key);
        if (raw === "true") {
            return true;
        }
        if (raw === "false") {
            return false;
        }
        return null;
    }

    public setBoolean(key: string, value: boolean): void {
        this.setString(key, JSON.stringify(value));
    }

    public getJSON<T>(key: string): T | null {
        const raw = this.getString(key);
        if (raw === null) {
            return null;
        }
        try {
            return JSON.parse(raw) as T;
        } catch {
            return null;
        }
    }

    public setJSON<T>(key: string, value: T): void {
        this.setString(key, JSON.stringify(value));
    }

    public remove(key: string): void {
        const backend = this.getBackend();
        if (!backend) {
            return;
        }
        backend.removeItem(this.getFullKey(key));
    }

    public removeKeys(keys: readonly string[]): void {
        for (const key of keys) {
            this.remove(key);
        }
    }
}
