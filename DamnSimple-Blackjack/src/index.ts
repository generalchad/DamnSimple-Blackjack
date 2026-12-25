// src/index.ts
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { RenderingManager } from "@babylonjs/core/Rendering/renderingManager";
import { Logger as BabylonLogger } from "@babylonjs/core/Misc/logger";
import { Scene } from "@babylonjs/core/scene";
import type { FloorHost } from "./scenes/CasinoFloorScene";
import type { FloorSeat, GameScene, GameSceneOptions } from "./scenes/GameScene";
import { GAME_LOADERS } from "./games/GameFiles";
import { GameStorage } from "./game/GameStorage";
import { PlayerFunds } from "./game/PlayerFunds";
import { Constants, QualityLevel, UIScaleLevel, UIScaleSettings } from "./Constants";
import { Logger } from "./utils/Logger";
import type { DebugWindow } from "./debug/DebugWindow";
import { HudHost } from "./ui/HudHost";
import { hideLoadingSign, showLoadingError } from "./ui/LoadingSign";
import { loadThemeFonts } from "./ui/ThemeFonts";
import { TableMode } from "./game/TableSession";
import { OnlineClient, RecoveryCodeResult, RedeemRecoveryCodeResult } from "./online/OnlineClient";
import { redeemOnlineRecoveryCode } from "./online/OnlineHttpClient";
import { OnlineTableSession } from "./online/OnlineTableSession";
import { getMultiplayerServiceUrl } from "./online/ClientConfig";

// Parts of Babylon that add themselves to the engine. Without one, its feature fails while the game runs.
import "@babylonjs/core/Animations/animatable"; // scene.beginDirectAnimation
import "@babylonjs/core/Culling/ray"; // picking a mesh under the pointer

// The dealer uses group zero. Babylon skips the last player hand without an extra group.
RenderingManager.MAX_RENDERINGGROUPS = Constants.MAX_SPLIT_HANDS + 1;

class Game {
    private canvas: HTMLCanvasElement;
    private engine!: Engine;
    /** One scene and one HUD serve every table, so moving between tables keeps both. */
    private scene!: Scene;
    private hud!: HudHost;
    private gameScene: GameScene | null = null;
    /** Where the player sits on the casino floor, or null when the table is in a room of its own. */
    private floorSeat: FloorSeat | null = null;
    private activeMode: TableMode = "solo";
    private onlineClient: OnlineClient | null = null;
    private onlineSession: OnlineTableSession | null = null;

    private currencySign: string = "$";
    private currentQualityLevel: QualityLevel;
    private currentUIScaleLevel: UIScaleLevel;

    /**
     * Creates a new Game instance.
     *
     * Loads the current quality level and UI scale level from storage.
     * Creates a new Babylon engine.
     * Creates the initial GameScene and starts the game loop.
     *
     * @param tableScene The Blackjack table's class, which arrives in a file of its own.
     * @param openFloor Opens the casino floor in place of the table, while it is still being built.
     * @throws {Error} If the canvas element is not found, or if the engine cannot be initialized.
     */
    constructor(
        private readonly tableScene: typeof GameScene,
        openFloor: ((scene: Scene, hud: HudHost, host: FloorHost) => void) | null,
    ) {
        Logger.info("[Game] Constructor called");

        const canvas = document.getElementById("renderCanvas");
        if (!canvas || !(canvas instanceof HTMLCanvasElement)) {
            this.showError("Canvas element not found or is not a canvas");
            throw new Error("Canvas element not found or is not a canvas");
        }
        this.canvas = canvas;
        // A right-click takes a chip off the bet, so it must not open the browser's menu.
        // A long press on a touch screen opens the same menu in some browsers.
        this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());

        this.currentQualityLevel = GameStorage.loadQualityLevel();
        this.currentUIScaleLevel = GameStorage.loadUIScaleLevel();

        if (process.env.NODE_ENV === "production") {
            // Babylon's engine banner bypasses the game logger.
            BabylonLogger.LogLevels = BabylonLogger.WarningLogLevel | BabylonLogger.ErrorLogLevel;
        }

        try {
            // Keeping each frame after it is shown costs time on phones, and only debugging tools read it back.
            const preserveDrawingBuffer = process.env.NODE_ENV !== "production";
            this.engine = new Engine(this.canvas, true, { stencil: true, preserveDrawingBuffer }, true);
            Logger.info("[Game] Engine created");

            if (process.env.NODE_ENV !== "production") {
                (window as DebugWindow).engine = this.engine;
            }

            this.scene = new Scene(this.engine);
            this.hud = new HudHost(this.scene);
            this.hud.applyUIScale(UIScaleSettings[this.currentUIScaleLevel].scale);
            if (openFloor === null) {
                this.startTable();
            } else {
                openFloor(this.scene, this.hud, {
                    openTable: (mode, seat) => this.openFloorTable(mode, seat),
                    closeTable: () => this.closeFloorTable(),
                    openSettings: () => this.openSettings(),
                });
                this.showWhenReady();
            }

            this.engine.runRenderLoop(() => {
                // Without a table or the floor there is no camera to draw from.
                if (this.scene.activeCamera !== null) {
                    this.scene.render();
                }
            });

            window.addEventListener("resize", () => {
                this.engine.resize();
            });
        } catch (e) {
            this.showError(`Error initializing Babylon engine: ${e}`);
            Logger.error("Engine Initialization Error:", e);
        }
    }

    /** Shows an error on the loading sign and logs it. */
    private showError(message: string): void {
        showLoadingError(message);
        Logger.error(`[Game] Error: ${message}`);
    }

    /** Builds the table for the active mode, in place of any there is now. */
    private startTable(): void {
        Logger.info(`[Game] Starting the ${this.activeMode} table.`);
        this.gameScene?.dispose();
        this.gameScene = null;

        try {
            const floorSeat = this.floorSeat ?? undefined;
            const gameSceneOptions: GameSceneOptions =
                this.activeMode === "online" && this.onlineClient !== null && this.onlineSession !== null
                    ? {
                          session: this.onlineSession,
                          onlineClient: this.onlineClient,
                          onlineSession: this.onlineSession,
                          onJoinOnline: () => this.switchMode("online"),
                          onReturnToSolo: floorSeat?.onPlaySolo ?? (() => this.switchMode("solo")),
                          floorSeat,
                      }
                    : { onJoinOnline: () => this.switchMode("online"), floorSeat };
            const gameScene = new this.tableScene(this.scene, this.hud, () => this.openSettings(), gameSceneOptions);
            this.gameScene = gameScene;
            gameScene.getGameUI().setCurrencySign(this.currencySign);
            gameScene.applyGraphicsQualitySetting(this.currentQualityLevel);
            this.showWhenReady();
        } catch (e) {
            this.showError(`Error creating the game scene: ${e}`);
            Logger.error("Scene Creation Error:", e);
        }
    }

    private openFloorTable(mode: TableMode, seat: FloorSeat): Camera | null {
        this.floorSeat = seat;
        if (mode === "online") {
            this.switchMode("online");
        } else {
            this.startTable();
        }
        return this.gameScene?.getCamera() ?? null;
    }

    private closeFloorTable(): void {
        this.leaveOnline();
        this.gameScene?.dispose();
        this.gameScene = null;
        this.floorSeat = null;
    }

    private showWhenReady(): void {
        this.scene.executeWhenReady(() => {
            hideLoadingSign();
            // Lets a keyboard or screen reader start at the table, without taking focus from a dialog.
            if (document.activeElement === null || document.activeElement === document.body) {
                this.canvas.focus({ preventScroll: true });
            }
            Logger.info("[Game] Scene is ready.");
        });
    }

    /**
     * Switches between the offline solo table and the optional online table.
     * Leaving online disposes the session and disconnects the client while
     * leaving local solo saves untouched.
     */
    public switchMode(mode: TableMode): void {
        if (mode === "online") {
            const serviceUrl = getMultiplayerServiceUrl();
            if (serviceUrl === null) {
                Logger.warn("[Game] Multiplayer service is not configured; staying in solo mode.");
                return;
            }
            if (this.activeMode === "online" && this.onlineClient !== null) {
                void this.onlineClient.connect();
                return;
            }
            if (this.onlineClient === null) {
                this.onlineClient = new OnlineClient({ serviceUrl });
            }
            if (this.onlineSession === null) {
                this.onlineSession = new OnlineTableSession(this.onlineClient);
            }
            this.activeMode = "online";
            this.startTable();
            void this.onlineClient.connect();
            return;
        }

        this.leaveOnline();
        this.startTable();
    }

    private leaveOnline(): void {
        this.onlineSession?.dispose();
        this.onlineSession = null;
        this.onlineClient?.disconnect();
        this.onlineClient = null;
        this.activeMode = "solo";
    }

    /** Opens Settings over the table. */
    public openSettings(): void {
        this.hud.openSettings({
            mode: this.activeMode,
            multiplayerConfigured: getMultiplayerServiceUrl() !== null,
            quality: this.currentQualityLevel,
            uiScale: this.currentUIScaleLevel,
            currencySign: this.currencySign,
            houseRules: this.gameScene?.getGameUI().getHouseRules() ?? null,
            onQualityChange: (level) => this.changeGraphicsQuality(level),
            onUIScaleChange: (level) => this.changeUIScale(level),
            onCurrencyChange: (sign) => this.changeCurrency(sign),
            onResetFunds: () => this.resetSoloFunds(),
            onGenerateRecoveryCode: () => this.generateOnlineRecoveryCode(),
            onRedeemRecoveryCode: (code) => this.redeemOnlineRecoveryCode(code),
        });
    }

    private resetSoloFunds(): void {
        if (this.gameScene === null) {
            new PlayerFunds(GameStorage, Constants.DEFAULT_FUNDS).resetFunds();
        } else {
            this.gameScene.resetSoloFunds();
        }
    }

    private generateOnlineRecoveryCode(): Promise<RecoveryCodeResult> {
        if (this.activeMode !== "online" || this.onlineClient === null) {
            return Promise.resolve({ ok: false, error: "NOT_CONNECTED" });
        }
        return this.onlineClient.generateRecoveryCode();
    }

    private redeemOnlineRecoveryCode(code: string): Promise<RedeemRecoveryCodeResult> {
        if (this.activeMode === "online" && this.onlineClient !== null) {
            return this.onlineClient.redeemRecoveryCode(code);
        }
        // From Solo this only stores the session cookie, so joining later seats the recovered guest
        // directly instead of creating a throwaway guest and a ghost seat.
        const serviceUrl = getMultiplayerServiceUrl();
        if (serviceUrl === null) {
            return Promise.resolve({ ok: false, error: "NOT_CONNECTED" });
        }
        return redeemOnlineRecoveryCode(serviceUrl, code);
    }

    private changeCurrency(sign: string): void {
        this.currencySign = sign;
        this.gameScene?.getGameUI().setCurrencySign(sign);
    }

    /** Saves a new graphics quality and applies it to the table, unless it is already in use. */
    private changeGraphicsQuality(level: QualityLevel): void {
        if (this.currentQualityLevel === level) return;
        this.currentQualityLevel = level;
        GameStorage.saveQualityLevel(level);
        this.gameScene?.applyGraphicsQualitySetting(level);
    }

    /** Saves a new UI scale and applies it, unless it is already in use. */
    private changeUIScale(level: UIScaleLevel): void {
        if (this.currentUIScaleLevel === level) return;
        this.currentUIScaleLevel = level;
        GameStorage.saveUIScaleLevel(level);
        this.hud.applyUIScale(UIScaleSettings[level].scale);
    }
}

/** The casino floor stays out of production builds until it opens. `?floor=1` shows it on the dev server. */
async function loadFloorPreview(): Promise<((scene: Scene, hud: HudHost, host: FloorHost) => void) | null> {
    if (process.env.NODE_ENV !== "production") {
        if (new URLSearchParams(window.location.search).get("floor") === "1") {
            const { CasinoFloorScene } = await import("./scenes/CasinoFloorScene");
            return (scene, hud, host) => {
                (window as DebugWindow).casinoFloor = new CasinoFloorScene(scene, hud, host);
            };
        }
    }
    return null;
}

/** `?editor=1` on the dev server opens the casino's map to change it, in place of the game. */
async function openEditor(): Promise<boolean> {
    if (process.env.NODE_ENV !== "production") {
        if (new URLSearchParams(window.location.search).get("editor") === "1") {
            const [{ openMapEditor }] = await Promise.all([import("./editor/MapEditor"), loadThemeFonts()]);
            const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
            try {
                (window as DebugWindow).mapEditor = await openMapEditor(canvas);
            } catch (error) {
                Logger.error("[DOM] The map editor could not open:", error);
                showLoadingError(`Could not open the casino map. ${error instanceof Error ? error.message : ""}`);
            }
            return true;
        }
    }
    return false;
}

window.addEventListener("DOMContentLoaded", async () => {
    Logger.info("[DOM] DOM content loaded, loading the table and theme fonts...");
    try {
        if (await openEditor()) {
            return;
        }
        const [{ GameScene: tableScene }, openFloor] = await Promise.all([
            GAME_LOADERS.blackjack(),
            loadFloorPreview(),
            loadThemeFonts(),
        ]);
        Logger.info("[DOM] Table and theme fonts ready, creating game...");
        new Game(tableScene, openFloor);
    } catch (e) {
        Logger.error("[DOM] The game could not start:", e);
        showLoadingError("Could not start the game. Check your connection, then try again.");
    }

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("./sw.js").catch((err) => {
            Logger.warn("[SW] Service worker registration failed:", err);
        });
    }
});
