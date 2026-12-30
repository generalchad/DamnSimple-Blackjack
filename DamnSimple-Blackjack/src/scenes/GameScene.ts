// src/scenes/gamescene-ts
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { BlackjackGame } from "../game/BlackjackGame";
import { GameState } from "../game/GameState";
import { SoloTableSession } from "../game/SoloTableSession";
import { GameUI, SeatAtTable } from "../ui/GameUI";
import { HudHost } from "../ui/HudHost";
import type { DebugManager } from "../debug/DebugManager";
import { TableEnvironment } from "./components/TableEnvironment";
import { TableStatusDisplay } from "./components/TableStatusDisplay";
import { CardVisualizer } from "./components/CardVisualizer";
import { BetVisualizer } from "./components/BetVisualizer";
import { GameController } from "./components/GameController";
import { CENTRE_SEAT_SLOT } from "./components/SeatArcLayout";
import { BlackjackSeats } from "./seats/BlackjackSeats";
import { DEAL_CADENCE_MS, MultiSeatCardVisualizer } from "./components/MultiSeatCardVisualizer";
import { QualityLevel, SPOT_COUNT } from "../Constants";
import {
    MultiSeatPreviewData,
    MultiSeatPreviewOverlay,
    buildPreviewDealStartSnapshot,
    buildPreviewSnapshot,
} from "../debug/MultiSeatPreview";
import { DefaultDeckPositionXZ } from "./LayoutConstants";
import { Logger } from "../utils/Logger";
import type { BlackjackViews } from "../multiplayer/Protocol";
import type { OnlineClient } from "../online/OnlineClient";
import { OnlineTableSession } from "../online/OnlineTableSession";
import { OnlineGameController } from "./components/OnlineGameController";
import type { GameOptions, StationScene } from "./StationScene";

/**
 * One Blackjack table, solo or online, in a scene and on a HUD that both outlive it. `dispose` must
 * remove everything the table added to either.
 */
export class GameScene implements StationScene {
    private readonly scene: Scene;
    private readonly hud: HudHost;
    /** Holds everything the table draws, so the whole table can stand anywhere. */
    private readonly stationRoot: TransformNode;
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
    private onlineSession: OnlineTableSession | null = null;
    private onlineController: OnlineGameController | null = null;
    private multiSeatPreviewVisualizer: MultiSeatCardVisualizer | null = null;
    private multiSeatPreviewOverlay: MultiSeatPreviewOverlay | null = null;
    private cancelMultiSeatPreviewReplay: (() => void) | null = null;
    private seats: BlackjackSeats | null = null;
    private shownBet: number | null = null;

    constructor(scene: Scene, hud: HudHost, onOpenSettings: () => void, options: GameOptions = {}) {
        Logger.debug("GameScene constructor called");
        this.scene = scene;
        this.hud = hud;
        this.stationRoot = new TransformNode("stationRoot", scene);
        if (options.floorSeat !== undefined) {
            const { x, y, z, rotationY } = options.floorSeat.placement;
            this.stationRoot.position.set(x, y, z);
            this.stationRoot.rotation.y = rotationY;
        }

        if (options.onlineClient === undefined) {
            this.initializeSoloSession(onOpenSettings, options);
        } else {
            this.initializeOnlineSession(options.onlineClient.as<BlackjackViews>(), onOpenSettings, options);
        }

        Logger.debug("GameScene construction complete.");
    }

    private initializeSoloSession(onOpenSettings: () => void, options: GameOptions): void {
        // --- Order of Initialization ---
        // 1. Core Game Logic
        Logger.debug("[GS] Creating BlackjackGame...");
        const blackjackGame = new BlackjackGame();
        this.blackjackGame = blackjackGame;
        const soloSession = new SoloTableSession(blackjackGame);
        if (options.floorSeat !== undefined && soloSession.getGameState() === GameState.Initial) {
            soloSession.sitDown();
        }
        Logger.debug("[GS] BlackjackGame created.");

        // 2. Visualizers (needs scene, game logic, conceptual deck position XZ)
        //    Pass the default XZ position from constants.
        Logger.debug("[GS] Creating CardVisualizer...");
        const cardVisualizer = new CardVisualizer(
            this.stationRoot,
            blackjackGame,
            DefaultDeckPositionXZ, // Pass the XZ vector from constants
        );
        this.cardVisualizer = cardVisualizer;
        Logger.debug("[GS] CardVisualizer created.");
        const betVisualizer = new BetVisualizer(this.stationRoot, blackjackGame, cardVisualizer);
        this.betVisualizer = betVisualizer;

        // 3. Environment (needs scene; the deck reads the shoe to know how tall to be)
        Logger.debug("[GS] Creating TableEnvironment...");
        this.tableEnvironment = new TableEnvironment(
            this.stationRoot,
            () => blackjackGame.getHandManager().getCardsRemainingInDeck(),
            SPOT_COUNT,
            casinoFloorY(options),
        );
        const seat = this.takeSeat(options);
        this.seats?.seat([CENTRE_SEAT_SLOT], CENTRE_SEAT_SLOT);
        this.tableStatusDisplay = new TableStatusDisplay(this.stationRoot);
        Logger.debug("[GS] TableEnvironment created.");

        // 4. UI (depends on scene, game logic, needs callbacks)
        Logger.debug("[GS] Creating GameUI...");
        this.gameUI = new GameUI(
            this.hud,
            this.stationRoot,
            soloSession,
            onOpenSettings,
            this.clearTable.bind(this),
            () => this.gameController?.isAnimating() ?? false,
            (bet) => {
                betVisualizer.setPendingBet(bet);
                this.moveChips(bet);
            },
            options.onJoinOnline,
            options.onReturnToSolo,
            (status) => this.tableStatusDisplay?.setStatus(status),
            options.floorSeat,
            seat,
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
                this.previewOnceSeated(previewSeats === "6" ? 6 : 7);
            }
        }
    }

    /** Opens the preview when the player has sat down, which is when the floor brings the table's panels up. */
    private previewOnceSeated(seatCount: 6 | 7): void {
        const observer = this.scene.onBeforeRenderObservable.add(() => {
            const isSeated = this.scene.activeCamera === this.getCamera();
            if (isSeated || this.disposed) {
                this.scene.onBeforeRenderObservable.remove(observer);
            }
            if (isSeated && !this.disposed) {
                this.showMultiSeatPreview(seatCount);
            }
        });
    }

    private initializeOnlineSession(
        onlineClient: OnlineClient,
        onOpenSettings: () => void,
        options: GameOptions,
    ): void {
        const onlineSession = new OnlineTableSession(onlineClient);
        this.onlineSession = onlineSession;

        Logger.debug("[GS] Creating MultiSeatCardVisualizer...");
        const multiSeatVisualizer = new MultiSeatCardVisualizer(this.stationRoot, DefaultDeckPositionXZ);
        this.multiSeatVisualizer = multiSeatVisualizer;

        Logger.debug("[GS] Creating TableEnvironment...");
        this.tableEnvironment = new TableEnvironment(
            this.stationRoot,
            () => this.multiSeatVisualizer?.getShoeCardsRemaining() ?? 0,
            onlineClient.getSnapshot()?.maxSeats,
            casinoFloorY(options),
        );
        this.tableEnvironment.showSeatView(
            onlineClient.getSnapshot()?.maxSeats ?? SPOT_COUNT,
            onlineClient.getPrivateState()?.seatIndex ?? null,
        );
        const seat = this.takeSeat(options, onlineClient.getSnapshot()?.maxSeats);
        const seatEveryone = (): void => {
            const taken = onlineClient.getSnapshot()?.seats.filter(({ status }) => status !== "empty") ?? [];
            this.seats?.seat(
                taken.map(({ seatIndex }) => seatIndex),
                onlineClient.getPrivateState()?.seatIndex ?? null,
            );
        };
        seatEveryone();
        Logger.debug("[GS] TableEnvironment created.");

        Logger.debug("[GS] Creating GameUI...");
        this.gameUI = new GameUI(
            this.hud,
            this.stationRoot,
            onlineSession,
            onOpenSettings,
            () => this.clearTable(),
            () => false,
            (bet) => this.moveChips(bet),
            options.onJoinOnline,
            options.onReturnToSolo,
            undefined,
            options.floorSeat,
            seat,
        );
        Logger.debug("[GS] GameUI created.");

        Logger.debug("[GS] Creating OnlineGameController...");
        this.onlineController = new OnlineGameController(
            this.scene,
            onlineClient,
            onlineSession,
            this.gameUI,
            multiSeatVisualizer,
            (maxSeats, seatIndex) => {
                this.tableEnvironment.showSeatView(maxSeats, seatIndex);
                seatEveryone();
            },
            (event) => {
                seatEveryone();
                const isOther = "seatIndex" in event && event.seatIndex !== onlineClient.getPrivateState()?.seatIndex;
                if (isOther && event.type === "bet_placed") {
                    this.seats?.act("place", event.seatIndex);
                }
            },
        );
        Logger.debug("[GS] OnlineGameController created.");
    }

    /** Gives the player a body at a table on the casino floor. A table in a room of its own is seen from above. */
    private takeSeat({ floorSeat }: GameOptions, slots?: number): SeatAtTable | undefined {
        if (floorSeat === undefined) {
            return undefined;
        }
        const seats = new BlackjackSeats(this.tableEnvironment.getCamera(), floorSeat.placement, slots);
        this.seats = seats;
        this.tableEnvironment.useSeats(seats);
        return { view: seats.eyes, perform: (command) => seats.perform(command) };
    }

    /** The player's hand puts down or takes back what they change on the betting panel. */
    private moveChips(bet: number): void {
        if (this.shownBet !== null && bet !== this.shownBet) {
            this.seats?.act(bet > this.shownBet ? "place" : "take");
        }
        this.shownBet = bet;
    }

    public showMultiSeatPreview(seatCount: 6 | 7 = 7): void {
        const seat = Number(new URLSearchParams(window.location.search).get("previewSeat"));
        const preview = buildPreviewSnapshot(
            seatCount,
            Number.isInteger(seat) && seat >= 1 && seat <= seatCount ? seat - 1 : undefined,
        );
        this.disposeMultiSeatPreview();
        this.hud.setVisible(false);
        this.tableEnvironment.showSeatView(seatCount, preview.localSeatIndex);
        this.seats?.seat(
            preview.snapshot.seats.map(({ seatIndex }) => seatIndex),
            preview.localSeatIndex,
        );
        this.cardVisualizer?.clearTable();
        this.multiSeatPreviewVisualizer = new MultiSeatCardVisualizer(this.stationRoot, DefaultDeckPositionXZ);
        this.multiSeatPreviewOverlay = new MultiSeatPreviewOverlay(
            this.stationRoot,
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
            this.seats?.seat([CENTRE_SEAT_SLOT], CENTRE_SEAT_SLOT);
            this.hud.setVisible(true);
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
        Logger.debug(`[GameScene] Applying graphics quality: ${level}`);
        this.tableStatusDisplay?.setQualityLevel(level);
        this.multiSeatVisualizer?.setQualityLevel(level);
        this.cardVisualizer?.setQualityLevel(level);
    }

    /** Puts the solo player's funds, on the table and in the save, back to the starting amount. */
    public resetSoloFunds(): void {
        this.blackjackGame?.resetFunds();
        this.gameController?.update();
    }

    public setCurrencySign(sign: string): void {
        this.gameUI.setCurrencySign(sign);
    }

    // --- Getters ---
    public getHouseRules(): string[] {
        return this.gameUI.getHouseRules();
    }
    public getGameUI(): GameUI {
        return this.gameUI;
    }
    /** What the player sees the table through. */
    public getCamera(): UniversalCamera {
        return this.tableEnvironment.getCamera();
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
        this.gameController?.dispose();
        this.gameController = null;
        this.onlineController?.dispose();
        this.onlineController = null;
        this.onlineSession?.dispose();
        this.onlineSession = null;
        this.gameUI?.dispose();
        this.debugManager?.dispose();
        this.debugManager = null;
        this.cardVisualizer?.dispose();
        this.cardVisualizer = null;
        this.betVisualizer?.dispose();
        this.betVisualizer = null;
        this.multiSeatVisualizer?.dispose();
        this.multiSeatVisualizer = null;
        this.tableStatusDisplay?.dispose();
        this.tableEnvironment?.dispose();
        this.seats?.dispose();
        this.stationRoot.dispose();
        Logger.debug("GameScene disposed.");
    }
}

/** The casino floor is drawn at height 0, and a table is placed by its top. */
function casinoFloorY({ floorSeat }: GameOptions): number | undefined {
    return floorSeat === undefined ? undefined : -floorSeat.placement.y;
}
