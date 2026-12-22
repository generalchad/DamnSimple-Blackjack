// src/scenes/gamescene-ts
import { Scene, Engine, Color4 } from "@babylonjs/core";
import { BlackjackGame } from "../game/BlackjackGame";
import { SoloTableSession } from "../game/SoloTableSession";
import { TableSession } from "../game/TableSession";
import { GameUI } from "../ui/GameUI";
import type { DebugManager } from "../debug/DebugManager";
import { TableEnvironment } from "./components/TableEnvironment";
import { TableStatusDisplay } from "./components/TableStatusDisplay";
import { CardVisualizer } from "./components/CardVisualizer";
import { BetVisualizer } from "./components/BetVisualizer";
import { GameController } from "./components/GameController";
import { DEAL_CADENCE_MS, MultiSeatCardVisualizer } from "./components/MultiSeatCardVisualizer";
import { QualityLevel, SPOT_COUNT, UIScaleLevel, UIScaleSettings } from "../Constants";
import {
    MultiSeatPreviewData,
    MultiSeatPreviewOverlay,
    buildPreviewDealStartSnapshot,
    buildPreviewSnapshot,
} from "../debug/MultiSeatPreview";
import { DefaultDeckPositionXZ } from "./LayoutConstants";
import { Logger } from "../utils/Logger";
import { OnlineClient } from "../online/OnlineClient";
import { OnlineTableSession } from "../online/OnlineTableSession";
import { OnlineGameController } from "./components/OnlineGameController";

export interface GameSceneOptions {
    session?: TableSession;
    onlineClient?: OnlineClient;
    onlineSession?: OnlineTableSession;
    onJoinOnline?: () => void;
    onReturnToSolo?: () => void;
}

export class GameScene {
    private scene: Scene;
    private blackjackGame: BlackjackGame | null = null;
    private gameUI!: GameUI;
    private debugManager: DebugManager | null = null;
    private disposed: boolean = false;
    private tableEnvironment!: TableEnvironment;
    private tableStatusDisplay?: TableStatusDisplay;
    private cardVisualizer: CardVisualizer | null = null;
    private betVisualizer: BetVisualizer | null = null;
    private gameController: GameController | null = null;
    private multiSeatVisualizer: MultiSeatCardVisualizer | null = null;
    private onlineController: OnlineGameController | null = null;
    private multiSeatPreviewVisualizer: MultiSeatCardVisualizer | null = null;
    private multiSeatPreviewOverlay: MultiSeatPreviewOverlay | null = null;
    private cancelMultiSeatPreviewReplay: (() => void) | null = null;

    constructor(engine: Engine, canvas: HTMLCanvasElement, onOpenSettings: () => void, options: GameSceneOptions = {}) {
        Logger.debug("GameScene constructor called");
        this.scene = new Scene(engine);
        this.scene.clearColor = new Color4(0.1, 0.1, 0.1, 1); // Dark background for the game scene

        if (options.session?.mode === "online") {
            this.initializeOnlineSession(onOpenSettings, options);
        } else {
            this.initializeSoloSession(onOpenSettings, options);
        }

        Logger.debug("GameScene construction complete.");
    }

    private initializeSoloSession(onOpenSettings: () => void, options: GameSceneOptions): void {
        // --- Order of Initialization ---
        // 1. Core Game Logic
        Logger.debug("[GS] Creating BlackjackGame...");
        const blackjackGame = new BlackjackGame();
        this.blackjackGame = blackjackGame;
        const soloSession = new SoloTableSession(blackjackGame);
        Logger.debug("[GS] BlackjackGame created.");

        // 2. Visualizers (needs scene, game logic, conceptual deck position XZ)
        //    Pass the default XZ position from constants.
        Logger.debug("[GS] Creating CardVisualizer...");
        const cardVisualizer = new CardVisualizer(
            this.scene,
            blackjackGame,
            DefaultDeckPositionXZ, // Pass the XZ vector from constants
        );
        this.cardVisualizer = cardVisualizer;
        Logger.debug("[GS] CardVisualizer created.");
        const betVisualizer = new BetVisualizer(this.scene, blackjackGame, cardVisualizer);
        this.betVisualizer = betVisualizer;

        // 3. Environment (needs scene; the deck reads the shoe to know how tall to be)
        Logger.debug("[GS] Creating TableEnvironment...");
        this.tableEnvironment = new TableEnvironment(this.scene, () =>
            blackjackGame.getHandManager().getCardsRemainingInDeck(),
        );
        this.tableStatusDisplay = new TableStatusDisplay(this.scene);
        Logger.debug("[GS] TableEnvironment created.");

        // 4. UI (depends on scene, game logic, needs callbacks)
        Logger.debug("[GS] Creating GameUI...");
        this.gameUI = new GameUI(
            this.scene,
            soloSession,
            onOpenSettings,
            this.clearTable.bind(this),
            () => this.gameController?.isAnimating() ?? false,
            (bet) => betVisualizer.setPendingBet(bet),
            options.onJoinOnline,
            options.onReturnToSolo,
            (status) => this.tableStatusDisplay?.setStatus(status),
        );
        Logger.debug("[GS] GameUI created.");

        // 5. Debug Manager (loaded lazily in development only so production drops it)
        if (process.env.NODE_ENV !== "production") {
            Logger.debug("[GS] Loading DebugManager...");
            void import("../debug/DebugManager")
                .then(({ DebugManager }) => {
                    if (this.disposed) {
                        return;
                    }
                    this.debugManager = new DebugManager(this, cardVisualizer, blackjackGame);
                    this.debugManager.updateDebugHandDisplay();
                    Logger.debug("[GS] DebugManager created.");
                })
                .catch((err) => {
                    Logger.error("[GS] Failed to load DebugManager:", err);
                });
        }

        // 6. Controller (depends on all above, orchestrates interactions)
        Logger.debug("[GS] Creating GameController...");
        this.gameController = new GameController(this.scene, blackjackGame, this.gameUI, cardVisualizer, () =>
            this.debugManager?.updateDebugHandDisplay(),
        );
        Logger.debug("[GS] GameController created.");

        // Initial update/restore logic is handled within GameController constructor

        if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
            const previewSeats = new URLSearchParams(window.location.search).get("previewSeats");
            if (previewSeats === "6" || previewSeats === "7") {
                this.showMultiSeatPreview(previewSeats === "6" ? 6 : 7);
            }
        }
    }

    private initializeOnlineSession(onOpenSettings: () => void, options: GameSceneOptions): void {
        const onlineClient = options.onlineClient;
        const onlineSession = options.onlineSession;
        if (onlineClient === undefined || onlineSession === undefined) {
            throw new Error("Online GameScene requires onlineClient and onlineSession options");
        }

        Logger.debug("[GS] Creating MultiSeatCardVisualizer...");
        const multiSeatVisualizer = new MultiSeatCardVisualizer(this.scene, DefaultDeckPositionXZ);
        this.multiSeatVisualizer = multiSeatVisualizer;

        Logger.debug("[GS] Creating TableEnvironment...");
        this.tableEnvironment = new TableEnvironment(
            this.scene,
            () => this.multiSeatVisualizer?.getShoeCardsRemaining() ?? 0,
            onlineClient.getSnapshot()?.maxSeats,
        );
        this.tableEnvironment.showSeatView(
            onlineClient.getSnapshot()?.maxSeats ?? SPOT_COUNT,
            onlineClient.getPrivateState()?.seatIndex ?? null,
        );
        Logger.debug("[GS] TableEnvironment created.");

        Logger.debug("[GS] Creating GameUI...");
        this.gameUI = new GameUI(
            this.scene,
            onlineSession,
            onOpenSettings,
            () => this.clearTable(),
            () => false,
            () => {},
            options.onJoinOnline,
            options.onReturnToSolo,
        );
        Logger.debug("[GS] GameUI created.");

        Logger.debug("[GS] Creating OnlineGameController...");
        this.onlineController = new OnlineGameController(
            this.scene,
            onlineClient,
            onlineSession,
            this.gameUI,
            multiSeatVisualizer,
            (maxSeats, seatIndex) => this.tableEnvironment.showSeatView(maxSeats, seatIndex),
        );
        Logger.debug("[GS] OnlineGameController created.");
    }

    public showMultiSeatPreview(seatCount: 6 | 7 = 7): void {
        const seat = Number(new URLSearchParams(window.location.search).get("previewSeat"));
        const preview = buildPreviewSnapshot(
            seatCount,
            Number.isInteger(seat) && seat >= 1 && seat <= seatCount ? seat - 1 : undefined,
        );
        this.disposeMultiSeatPreview();
        this.gameUI.setVisible(false);
        this.tableEnvironment.showSeatView(seatCount, preview.localSeatIndex);
        this.cardVisualizer?.clearTable();
        this.multiSeatPreviewVisualizer = new MultiSeatCardVisualizer(this.scene, DefaultDeckPositionXZ);
        this.multiSeatPreviewOverlay = new MultiSeatPreviewOverlay(
            this.scene,
            preview.snapshot,
            preview.localSeatIndex,
            {
                onSelectSeats: (nextSeatCount) => this.showMultiSeatPreview(nextSeatCount),
                onReplayDeal: () => this.replayMultiSeatPreviewDeal(preview),
                onClose: () => this.hideMultiSeatPreview(),
            },
        );
        this.replayMultiSeatPreviewDeal(preview);
        Logger.info(`[GameScene] Showing ${seatCount}-seat preview.`);
    }

    public hideMultiSeatPreview(): void {
        const hadPreview = this.multiSeatPreviewVisualizer !== null || this.multiSeatPreviewOverlay !== null;
        this.disposeMultiSeatPreview();
        if (hadPreview) {
            this.tableEnvironment.setSpotCount(SPOT_COUNT);
            this.tableEnvironment.showSoloView();
            this.gameUI.setVisible(true);
            if (this.cardVisualizer !== null) {
                void this.cardVisualizer.renderCards(true);
            }
            Logger.info("[GameScene] Multi-seat preview closed.");
        }
    }

    private disposeMultiSeatPreview(): void {
        if (this.cancelMultiSeatPreviewReplay !== null) {
            this.cancelMultiSeatPreviewReplay();
            this.cancelMultiSeatPreviewReplay = null;
        }
        if (this.multiSeatPreviewOverlay !== null) {
            this.multiSeatPreviewOverlay.dispose();
            this.multiSeatPreviewOverlay = null;
        }
        if (this.multiSeatPreviewVisualizer !== null) {
            this.multiSeatPreviewVisualizer.dispose();
            this.multiSeatPreviewVisualizer = null;
        }
    }

    private replayMultiSeatPreviewDeal(preview: MultiSeatPreviewData): void {
        const visualizer = this.multiSeatPreviewVisualizer;
        if (visualizer === null) {
            return;
        }
        if (this.cancelMultiSeatPreviewReplay !== null) {
            this.cancelMultiSeatPreviewReplay();
            this.cancelMultiSeatPreviewReplay = null;
        }
        const startSnapshot = buildPreviewDealStartSnapshot(preview.snapshot, preview.dealEvents.length);
        visualizer.applySnapshot(startSnapshot, preview.localSeatIndex);
        const events = preview.dealEvents;
        const cardIds = new Set<string>();
        for (const event of events) {
            if (event.type === "card_dealt") {
                cardIds.add(event.card.id);
            }
        }

        const timers = new Set<number>();
        let cancelled = false;
        let startedAt = 0;
        let nextEventIndex = 0;
        const schedule = (callback: () => void, delayMs: number): void => {
            const id = window.setTimeout(() => {
                timers.delete(id);
                callback();
            }, delayMs);
            timers.add(id);
        };
        const hasActiveCardAnimation = (): boolean => {
            for (const cardId of cardIds) {
                const mesh = visualizer.getCardMesh(cardId);
                if (mesh !== undefined && this.scene.getAllAnimatablesByTarget(mesh).length > 0) {
                    return true;
                }
            }
            return false;
        };
        const finishWhenIdle = (): void => {
            if (cancelled) {
                return;
            }
            if (visualizer.getPendingDealCount() > 0 || hasActiveCardAnimation()) {
                schedule(finishWhenIdle, 32);
                return;
            }
            const durationMs = performance.now() - startedAt;
            const fps = this.scene.getEngine().getFps();
            Logger.info(
                `[MultiSeatPreview] ${preview.snapshot.maxSeats}-seat staggered deal of ${events.length} cards took ${durationMs.toFixed(0)} ms; FPS sample ${fps.toFixed(1)}.`,
            );
        };
        const applyNextEvent = (): void => {
            if (cancelled) {
                return;
            }
            const event = events[nextEventIndex];
            if (event === undefined) {
                finishWhenIdle();
                return;
            }
            if (nextEventIndex === 0) {
                startedAt = performance.now();
            }
            nextEventIndex++;
            visualizer.applyEvent(event);
            if (nextEventIndex >= events.length) {
                finishWhenIdle();
            } else {
                schedule(applyNextEvent, DEAL_CADENCE_MS);
            }
        };
        this.cancelMultiSeatPreviewReplay = () => {
            cancelled = true;
            for (const id of timers) {
                window.clearTimeout(id);
            }
            timers.clear();
        };
        applyNextEvent();
    }

    public clearTable(): void {
        if (this.onlineController !== null) {
            this.onlineController.clearTable();
            return;
        }
        this.gameController?.clearTable();
    }

    public update(): void {
        if (this.onlineController !== null) {
            this.onlineController.update();
            return;
        }
        this.gameController?.update();
    }

    /**
     * Applies a new graphics quality setting to the scene's components.
     * @param level The quality level to apply.
     */
    public applyGraphicsQualitySetting(level: QualityLevel): void {
        this.tableStatusDisplay?.setQualityLevel(level);
        if (this.multiSeatVisualizer !== null) {
            Logger.debug(`[GameScene] Applying graphics quality: ${level}`);
            this.multiSeatVisualizer.setQualityLevel(level);
            return;
        }
        if (this.cardVisualizer !== null) {
            Logger.debug(`[GameScene] Applying graphics quality: ${level}`);
            this.cardVisualizer.setQualityLevel(level);
            // Clear existing card meshes to force them to be recreated with new materials/textures
            this.cardVisualizer.clearTable();
            // Force a re-render of cards to apply new textures immediately
            this.cardVisualizer.renderCards(true);
            Logger.debug(`[GameScene] Graphics quality applied and cards re-rendered.`);
        }
    }

    /**
     * Applies a new UI scale setting to the scene's UI components.
     * @param level The UI scale level to apply.
     */
    public applyUIScaleSetting(level: UIScaleLevel): void {
        if (this.gameUI) {
            const scaleFactor = UIScaleSettings[level].scale;
            this.gameUI.applyUIScale(scaleFactor);
        }
    }

    // --- Getters ---
    public getGameUI(): GameUI {
        return this.gameUI;
    }
    public getScene(): Scene {
        return this.scene;
    }
    public getBlackjackGame(): BlackjackGame | null {
        return this.blackjackGame;
    }

    public dispose(): void {
        Logger.debug("Disposing GameScene");
        this.disposed = true;
        this.disposeMultiSeatPreview();
        this.onlineController?.dispose();
        this.onlineController = null;
        this.gameUI?.dispose();
        this.debugManager?.dispose();
        this.debugManager = null;
        this.cardVisualizer?.clearTable();
        this.cardVisualizer = null;
        this.betVisualizer?.dispose();
        this.betVisualizer = null;
        this.multiSeatVisualizer?.dispose();
        this.multiSeatVisualizer = null;
        this.tableStatusDisplay?.dispose();
        this.tableEnvironment?.dispose();
        this.scene.dispose();
        Logger.debug("GameScene disposed.");
    }
}
