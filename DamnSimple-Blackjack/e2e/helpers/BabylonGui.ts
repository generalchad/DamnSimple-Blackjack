import { BrowserContext, Page } from "@playwright/test";

const DEFAULT_TIMEOUT_MS = 20_000;
const MIN_VISIBLE_ALPHA = 0.9;
const BET_CHIP_VALUES = [500, 100, 25, 5] as const;

export interface GuiControlInfo {
    found: boolean;
    visible: boolean;
    enabled: boolean;
    hitTestVisible: boolean;
    alpha: number;
    text: string;
    /** Centre of the control in page CSS pixels, or null while it has no measure. */
    centre: { x: number; y: number } | null;
    /** In page CSS pixels, or null while it has no measure. */
    size: { width: number; height: number } | null;
}

export interface WaitOptions {
    /** Require the control to accept input. Defaults to true. */
    readonly enabled?: boolean;
    readonly minAlpha?: number;
    readonly timeoutMs?: number;
}

interface GuiNode {
    name: string;
    parent: GuiNode | null;
    isVisible: boolean;
    isEnabled: boolean;
    isHitTestVisible?: boolean;
    alpha: number;
    text?: string;
    textBlock?: { text: string } | null;
    _currentMeasure: { left: number; top: number; width: number; height: number };
}

interface GuiTexture {
    getControlByName(name: string): GuiNode | null;
    getSize(): { width: number; height: number };
}

export interface TableStatusInfo {
    found: boolean;
    visible: boolean;
    text: string;
    tone: string;
}

declare global {
    interface Window {
        __e2eProbe: (name: string) => GuiControlInfo;
        __e2eGameSocket: WebSocket | undefined;
        engine?: {
            scenes: {
                activeCamera?: { position: { x: number; y: number; z: number } };
                textures: unknown[];
                meshes?: { name: string; metadata?: unknown }[];
                transformNodes?: unknown[];
                materials?: unknown[];
                lights?: unknown[];
                cameras?: unknown[];
            }[];
        };
    }
}

/** Runs in every page: a GUI probe plus a handle on the game's WebSocket (not webpack's). */
function installBrowserHooks(): void {
    const NativeSocket = window.WebSocket;
    function WrappedSocket(this: unknown, url: string | URL, protocols?: string | string[]): WebSocket {
        const socket = protocols === undefined ? new NativeSocket(url) : new NativeSocket(url, protocols);
        if (!String(url).includes("/webpack-hmr")) {
            window.__e2eGameSocket = socket;
        }
        return socket;
    }
    WrappedSocket.prototype = NativeSocket.prototype;
    for (const constant of ["CONNECTING", "OPEN", "CLOSING", "CLOSED"] as const) {
        Object.defineProperty(WrappedSocket, constant, { value: NativeSocket[constant] });
    }
    window.WebSocket = WrappedSocket as unknown as typeof WebSocket;

    const absent: GuiControlInfo = {
        found: false,
        visible: false,
        enabled: false,
        hitTestVisible: false,
        alpha: 0,
        text: "",
        centre: null,
        size: null,
    };
    window.__e2eProbe = (name: string): GuiControlInfo => {
        const canvas = document.getElementById("renderCanvas");
        for (const scene of window.engine?.scenes ?? []) {
            for (const candidate of scene.textures) {
                const texture = candidate as GuiTexture;
                if (typeof texture.getControlByName !== "function") {
                    continue;
                }
                const control = texture.getControlByName(name);
                if (control === null) {
                    continue;
                }
                let visible = true;
                let enabled = true;
                let alpha = 1;
                for (
                    let node: GuiNode | null | undefined = control;
                    node !== null && node !== undefined;
                    node = node.parent
                ) {
                    visible = visible && node.isVisible;
                    enabled = enabled && node.isEnabled;
                    alpha *= node.alpha;
                }
                const measure = control._currentMeasure;
                let centre: GuiControlInfo["centre"] = null;
                let size: GuiControlInfo["size"] = null;
                if (canvas !== null && measure.width > 0 && measure.height > 0) {
                    const rect = canvas.getBoundingClientRect();
                    const drawn = texture.getSize();
                    const across = rect.width / drawn.width;
                    const down = rect.height / drawn.height;
                    centre = {
                        x: rect.left + (measure.left + measure.width / 2) * across,
                        y: rect.top + (measure.top + measure.height / 2) * down,
                    };
                    size = { width: measure.width * across, height: measure.height * down };
                }
                const text = control.text ?? control.textBlock?.text ?? "";
                const hitTestVisible = control.isHitTestVisible !== false;
                return { found: true, visible, enabled, hitTestVisible, alpha, text, centre, size };
            }
        }
        return absent;
    };
}

export async function installGuiHooks(context: BrowserContext): Promise<void> {
    await context.addInitScript(installBrowserHooks);
}

export async function readGuiControl(page: Page, name: string): Promise<GuiControlInfo> {
    return page.evaluate((controlName) => window.__e2eProbe(controlName), name);
}

export async function readCameraPosition(page: Page) {
    return page.evaluate(() => {
        const position = window.engine?.scenes.find((scene) => scene.activeCamera)?.activeCamera?.position;
        return position && { x: position.x, y: position.y, z: position.z };
    });
}

export async function readTableStatus(page: Page): Promise<TableStatusInfo> {
    return page.evaluate(() => {
        for (const scene of window.engine?.scenes ?? []) {
            const mesh = scene.meshes?.find((candidate) => candidate.name === "tableStatusDisplay");
            if (mesh !== undefined && typeof mesh.metadata === "object" && mesh.metadata !== null) {
                const meta = mesh.metadata as { text?: unknown; tone?: unknown; visible?: unknown };
                return {
                    found: true,
                    visible: meta.visible === true,
                    text: typeof meta.text === "string" ? meta.text : "",
                    tone: typeof meta.tone === "string" ? meta.tone : "neutral",
                };
            }
        }
        return { found: false, visible: false, text: "", tone: "neutral" };
    });
}

function isReady(info: GuiControlInfo, options: WaitOptions): boolean {
    return (
        info.found &&
        info.visible &&
        info.centre !== null &&
        info.alpha >= (options.minAlpha ?? MIN_VISIBLE_ALPHA) &&
        (options.enabled === false || (info.enabled && info.hitTestVisible))
    );
}

/** Reads a control once a frame has been drawn, since one just shown keeps an old position until then. */
async function readDrawnGuiControl(page: Page, name: string): Promise<GuiControlInfo> {
    return page.evaluate(async (controlName) => {
        // The first callback can run ahead of the game's own; by the second, a whole frame has been drawn.
        for (let i = 0; i < 2; i++) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        return window.__e2eProbe(controlName);
    }, name);
}

/** Waits until the control can be clicked: shown, opaque, enabled and measured. */
export async function waitForGuiControl(page: Page, name: string, options: WaitOptions = {}): Promise<GuiControlInfo> {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const deadline = Date.now() + timeoutMs;
    let last: GuiControlInfo = await readGuiControl(page, name);
    for (;;) {
        if (isReady(last, options)) {
            last = await readDrawnGuiControl(page, name);
            if (isReady(last, options)) {
                return last;
            }
        }
        if (Date.now() > deadline) {
            throw new Error(`GUI control "${name}" was not ready within ${timeoutMs} ms: ${JSON.stringify(last)}`);
        }
        await page.waitForTimeout(50);
        last = await readGuiControl(page, name);
    }
}

export async function waitForGuiControlHidden(page: Page, name: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const info = await readGuiControl(page, name);
        if (!info.found || !info.visible || info.alpha === 0) {
            return;
        }
        if (Date.now() > deadline) {
            throw new Error(`GUI control "${name}" stayed visible for ${timeoutMs} ms: ${JSON.stringify(info)}`);
        }
        await page.waitForTimeout(50);
    }
}

/** A real pointer click at the centre of the control, as a player would make. */
export async function clickGuiControl(page: Page, name: string, options: WaitOptions = {}): Promise<void> {
    const info = await waitForGuiControl(page, name, options);
    const centre = info.centre as { x: number; y: number };
    await page.mouse.click(centre.x, centre.y);
}

async function readBetAmount(page: Page): Promise<number> {
    const info = await readGuiControl(page, "currentBetText");
    return Number.parseInt(info.text.replace(/[^0-9]/g, ""), 10);
}

async function waitForBetAmount(page: Page, expected: number): Promise<void> {
    const deadline = Date.now() + DEFAULT_TIMEOUT_MS;
    while ((await readBetAmount(page)) !== expected) {
        if (Date.now() > deadline) {
            throw new Error(`The bet panel never showed ${expected}; it shows ${await readBetAmount(page)}.`);
        }
        await page.waitForTimeout(50);
    }
}

/** Builds the bet from chip clicks, then clicks Confirm. The panel opens on a default bet, so it clears first. */
export async function placeBetViaChips(page: Page, targetChips: number): Promise<void> {
    await waitForGuiControl(page, "betPanel", { enabled: false });
    await waitForGuiControl(page, "currentBetText", { enabled: false });
    if ((await readBetAmount(page)) !== 0) {
        await clickGuiControl(page, "clearBetButton");
        await waitForBetAmount(page, 0);
    }
    let remaining = targetChips;
    let built = 0;
    for (const value of BET_CHIP_VALUES) {
        while (remaining >= value) {
            await clickGuiControl(page, `chip${value}`, { enabled: false });
            built += value;
            remaining -= value;
            await waitForBetAmount(page, built);
        }
    }
    if (remaining !== 0) {
        throw new Error(`${targetChips} chips cannot be built from the panel's chips.`);
    }
    await clickGuiControl(page, "confirmBetButton");
}

export async function waitForGameLoaded(page: Page): Promise<void> {
    await page.waitForFunction(() => document.getElementById("loadingIndicator")?.style.display === "none", null, {
        timeout: 60_000,
    });
}

/** Waits for the welcome screen. `sitDownButton` and, when online play is on, `joinOnlineButton` must show. */
export async function waitForWelcomeReady(page: Page, expectJoinButton: boolean): Promise<void> {
    await waitForGameLoaded(page);
    await waitForGuiControl(page, "sitDownButton", { timeoutMs: 60_000 });
    if (expectJoinButton) {
        await waitForGuiControl(page, "joinOnlineButton");
    }
}
