import { Scene } from "@babylonjs/core";
import { OnlineClient } from "../../multiplayer/OnlineClient";
import { OnlineTableSession } from "../../multiplayer/OnlineTableSession";
import { TableEvent } from "../../multiplayer/Protocol";
import { GameUI } from "../../ui/GameUI";
import { Logger } from "../../utils/Logger";
import { MultiSeatCardVisualizer } from "./MultiSeatCardVisualizer";
import { OnlineEventPacer } from "./OnlineEventPacer";

const COUNTDOWN_REFRESH_INTERVAL_MS = 250;

/**
 * Mediates between the online client, the multi-seat card visualizer, and the HUD.
 * It subscribes on construction and restores the current server snapshot on scene ready.
 * Table events pass through an `OnlineEventPacer`, so the HUD and the cards advance together.
 */
export class OnlineGameController {
    private readonly onlineClient: OnlineClient;
    private readonly onlineSession: OnlineTableSession;
    private readonly gameUI: GameUI;
    private readonly cardVisualizer: MultiSeatCardVisualizer;
    private readonly onSeatCount: (maxSeats: number) => void;
    private readonly eventPacer: OnlineEventPacer;
    private readonly unsubscribers: Array<() => void> = [];
    private countdownTimer: ReturnType<typeof setInterval> | null = null;
    private lastLocalSeatIndex: number | null = null;
    private disposed = false;
    private readonly handleVisibilityChange = (): void => {
        if (document.visibilityState === "hidden") {
            this.eventPacer.flushAndSnap();
        }
    };

    public constructor(
        scene: Scene,
        onlineClient: OnlineClient,
        onlineSession: OnlineTableSession,
        gameUI: GameUI,
        cardVisualizer: MultiSeatCardVisualizer,
        onSeatCount: (maxSeats: number) => void,
    ) {
        this.onlineClient = onlineClient;
        this.onlineSession = onlineSession;
        this.gameUI = gameUI;
        this.cardVisualizer = cardVisualizer;
        this.onSeatCount = onSeatCount;
        Logger.debug(`[OnlineController] Initializing ${onlineSession.mode} controller...`);

        this.onlineSession.setExternalEventPacing(true);
        this.eventPacer = new OnlineEventPacer({
            onDeliver: (event, snap) => this.deliverPacedEvent(event, snap),
            getServerNowMs: () => this.onlineClient.getServerNowMs(),
        });

        this.lastLocalSeatIndex = this.currentLocalSeatIndex();

        this.unsubscribers.push(
            this.onlineClient.onSnapshot((snapshot) => {
                const localSeatIndex = this.currentLocalSeatIndex();
                this.lastLocalSeatIndex = localSeatIndex;
                this.eventPacer.reset();
                this.onSeatCount(snapshot.maxSeats);
                this.cardVisualizer.applySnapshot(snapshot, localSeatIndex);
                this.gameUI.update();
            }),
        );

        this.unsubscribers.push(
            this.onlineClient.onEvent((event) => {
                this.eventPacer.enqueue(event);
            }),
        );

        this.unsubscribers.push(
            this.onlineClient.onPrivateState(() => {
                const nextSeatIndex = this.currentLocalSeatIndex();
                const snapshot = this.onlineClient.getSnapshot();
                // A snapshot reapply snaps every card to rest and cancels staggered deal
                // animations, so only reapply when the local seat assignment changes the arc.
                if (snapshot !== null && nextSeatIndex !== this.lastLocalSeatIndex) {
                    this.eventPacer.reset();
                    this.onSeatCount(snapshot.maxSeats);
                    this.cardVisualizer.applySnapshot(snapshot, nextSeatIndex);
                }
                this.lastLocalSeatIndex = nextSeatIndex;
                this.gameUI.update();
            }),
        );

        this.unsubscribers.push(
            this.onlineClient.onStateChange(() => {
                this.gameUI.update();
            }),
        );

        scene.executeWhenReady(() => {
            if (this.disposed) {
                return;
            }
            const snapshot = this.onlineClient.getSnapshot();
            if (snapshot === null) {
                return;
            }
            const localSeatIndex = this.currentLocalSeatIndex();
            this.lastLocalSeatIndex = localSeatIndex;
            this.eventPacer.reset();
            this.onSeatCount(snapshot.maxSeats);
            this.cardVisualizer.applySnapshot(snapshot, localSeatIndex);
            this.gameUI.update();
        });

        if (typeof document !== "undefined") {
            document.addEventListener("visibilitychange", this.handleVisibilityChange);
        }
        this.countdownTimer = globalThis.setInterval(() => {
            this.gameUI.update();
        }, COUNTDOWN_REFRESH_INTERVAL_MS);
    }

    public clearTable(): void {
        this.cardVisualizer.clearTable();
    }

    public update(): void {
        this.gameUI.update();
    }

    public dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        if (typeof document !== "undefined") {
            document.removeEventListener("visibilitychange", this.handleVisibilityChange);
        }
        // The session outlives this scene, so it must not lose events still waiting to be paced.
        this.eventPacer.flushTo((event) => this.onlineSession.applyEvent(event));
        this.onlineSession.setExternalEventPacing(false);
        if (this.countdownTimer !== null) {
            globalThis.clearInterval(this.countdownTimer);
            this.countdownTimer = null;
        }
        for (const unsubscribe of this.unsubscribers) {
            unsubscribe();
        }
        this.unsubscribers.length = 0;
        Logger.debug("[OnlineController] Disposed.");
    }

    private deliverPacedEvent(event: TableEvent, snap: boolean): void {
        this.onlineSession.applyEvent(event);
        this.cardVisualizer.applyEvent(event, snap);
        this.gameUI.update();
    }

    private currentLocalSeatIndex(): number | null {
        return this.onlineClient.getPrivateState()?.seatIndex ?? null;
    }
}
