import * as fs from "fs";
import * as path from "path";
import { LOADING_SIGN_FADE_MS, hideLoadingSign, showLoadingError } from "../LoadingSign";
import { Theme } from "../Theme";
import { THEME_FONTS } from "../ThemeFonts";
import { WELCOME_SIGN } from "../WelcomeSignLayout";

const html = fs.readFileSync(path.join(__dirname, "../../index.html"), "utf8");
const { phases, stepMs } = WELCOME_SIGN.marquee;

/** The page shows its sign before any script runs, so it repeats facts these tests keep true. */
describe("the loading sign in index.html", () => {
    it("uses only colours from the theme", () => {
        const themeColors = new Set(Object.values(Theme.color).map((color) => color.toLowerCase()));
        const pageColors = html.match(/(?<!&)#[0-9a-f]{6}\b|rgba\([^)]*\)/gi) ?? [];
        expect(pageColors.length).toBeGreaterThan(0);
        expect(pageColors.filter((color) => !themeColors.has(color.toLowerCase()))).toEqual([]);
    });

    it("chases at the welcome sign's pace", () => {
        expect(html).toContain(`animation: marquee-chase ${phases * stepMs}ms step-end infinite;`);
        expect(html).toContain(`animation-delay: calc(var(--phase) * ${stepMs}ms - ${phases * stepMs}ms);`);
        expect(html).toContain(`stroke-dasharray: 0 ${phases};`);
    });

    it("has one lit layer for each phase", () => {
        const layers = [...html.matchAll(/class="marquee-lit" style="--phase: (\d)"/g)].map((match) =>
            Number(match[1]),
        );
        expect(layers).toEqual(Array.from({ length: phases }, (_, phase) => phase));
    });

    it("fits whole sets of phases on every track", () => {
        const counts = [...html.matchAll(/pathLength="(\d+)"/g)].map((match) => Number(match[1]));
        expect(counts.length).toBeGreaterThan(0);
        expect(counts.filter((count) => count % phases !== 0)).toEqual([]);
    });

    it("fades for as long as the script waits before hiding it", () => {
        expect(html).toContain(`transition: opacity ${LOADING_SIGN_FADE_MS}ms`);
    });

    it.each(THEME_FONTS)("brings $family with it", ({ family, file }) => {
        expect(html).toContain(`<link rel="preload" href="${file}" as="font"`);
        expect(html).toMatch(new RegExp(`font-family: "${family}";\\s*src: url\\("${file}"\\)`));
    });
});

class FakeElement {
    public readonly style = { display: "" };
    public textContent = "";
    public readonly classes = new Set<string>();
    public readonly attributes = new Map<string, string>();
    public readonly classList = {
        add: (name: string): void => void this.classes.add(name),
        remove: (...names: string[]): void => names.forEach((name) => this.classes.delete(name)),
    };
    public readonly listeners = new Map<string, () => void>();
    public setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }
    public addEventListener(type: string, listener: () => void): void {
        this.listeners.set(type, listener);
    }
}

describe("hiding the loading sign and showing errors on it", () => {
    let sign: FakeElement;
    let message: FakeElement;
    let retry: FakeElement;
    const reload = jest.fn();

    beforeEach(() => {
        jest.useFakeTimers();
        sign = new FakeElement();
        message = new FakeElement();
        retry = new FakeElement();
        reload.mockClear();
        const elements: Record<string, FakeElement> = {
            loadingIndicator: sign,
            loadingMessage: message,
            loadingRetry: retry,
        };
        Object.defineProperty(globalThis, "window", { configurable: true, value: { location: { reload } } });
        Object.defineProperty(globalThis, "document", {
            configurable: true,
            value: { getElementById: (id: string) => elements[id] ?? null },
        });
    });

    afterEach(() => {
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
        Reflect.deleteProperty(globalThis, "document");
        Reflect.deleteProperty(globalThis, "window");
    });

    it("fades out, then leaves the page", () => {
        hideLoadingSign();
        expect(sign.classes.has("is-leaving")).toBe(true);
        expect(sign.style.display).toBe("");
        jest.advanceTimersByTime(LOADING_SIGN_FADE_MS);
        expect(sign.style.display).toBe("none");
        expect(sign.classes.size).toBe(0);
    });

    it("ignores the repeated hides that scene switches cause", () => {
        hideLoadingSign();
        jest.advanceTimersByTime(LOADING_SIGN_FADE_MS / 2);
        hideLoadingSign();
        jest.advanceTimersByTime(LOADING_SIGN_FADE_MS / 2);
        expect(sign.style.display).toBe("none");
        hideLoadingSign();
        expect(sign.classes.size).toBe(0);
        expect(jest.getTimerCount()).toBe(0);
    });

    it("keeps an error up when it arrives during the fade", () => {
        hideLoadingSign();
        showLoadingError("No WebGL");
        jest.advanceTimersByTime(LOADING_SIGN_FADE_MS * 2);
        expect(sign.style.display).toBe("");
        expect([...sign.classes]).toEqual(["is-error"]);
        expect(sign.attributes.get("role")).toBe("alert");
        expect(message.textContent).toBe("No WebGL");
    });

    it("brings a hidden sign back for an error", () => {
        hideLoadingSign();
        jest.advanceTimersByTime(LOADING_SIGN_FADE_MS);
        showLoadingError("Scene failed");
        expect(sign.style.display).toBe("");
        expect(message.textContent).toBe("Scene failed");
    });

    it("reloads the page when the player tries again", () => {
        showLoadingError("Could not load the table");
        expect(reload).not.toHaveBeenCalled();
        retry.listeners.get("click")?.();
        expect(reload).toHaveBeenCalledTimes(1);
    });
});
