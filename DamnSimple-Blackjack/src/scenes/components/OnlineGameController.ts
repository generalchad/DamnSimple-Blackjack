import { Scene } from "@babylonjs/core";
import { OnlineClient } from "../../multiplayer/OnlineClient";
import { OnlineTableSession } from "../../multiplayer/OnlineTableSession";
import { GameUI } from "../../ui/GameUI";
import { Logger } from "../../utils/Logger";
import { MultiSeatCardVisualizer } from "./MultiSeatCardVisualizer";

const COUNTDOWN_REFRESH_INTERVAL_MS = 250;

/**
 * Mediates between the online client, the multi-seat card visualizer, and the HUD.
 * It subscribes on construction and restores the current server snapshot on scene ready.
 */
export class OnlineGameController {
    private readonly onlineClient: OnlineClient;
    private readonly gameUI: GameUI;
    private readonly cardVisualizer: MultiSeatCardVisualizer;
    private readonly onSeatCount: (maxSeats: number) => void;
    private readonly unsubscribers: Array<() => void> = [];
    private countdownTimer: number | null = null;
    private lastLocalSeatIndex: number | null = null;
    private disposed = false;

    public constructor(
        scene: Scene,
        onlineClient: OnlineClient,
        onlineSession: OnlineTableSession,
        gameUI: GameUI,
        cardVisualizer: MultiSeatCardVisualizer,
        onSeatCount: (maxSeats: number) => void,
    ) {
        this.onlineClient = onlineClient;
        this.gameUI = gameUI;
        this.cardVisualizer = cardVisualizer;
        this.onSeatCount = onSeatCount;
        Logger.debug(`[OnlineController] Initializing ${onlineSession.mode} controller...`);

        this.lastLocalSeatIndex = this.currentLocalSeatIndex();

        this.unsubscribers.push(
            this.onlineClient.onSnapshot((snapshot) => {
                const localSeatIndex = this.currentLocalSeatIndex();
                this.lastLocalSeatIndex = localSeatIndex;
                this.onSeatCount(snapshot.maxSeats);
                this.cardVisualizer.applySnapshot(snapshot, localSeatIndex);
                this.gameUI.update();
            }),
        );

        this.unsubscribers.push(
            this.onlineClient.onEvent((event) => {
                this.cardVisualizer.applyEvent(event);
                this.gameUI.update();
            }),
        );

        this.unsubscribers.push(
            this.onlineClient.onPrivateState(() => {
                const nextSeatIndex = this.currentLocalSeatIndex();
                const snapshot = this.onlineClient.getSnapshot();
                // A snapshot reapply snaps every card to rest and cancels staggered deal
                // animations, so only reapply when the local seat assignment changes the arc.
                if (snapshot !== null && nextSeatIndex !== this.lastLocalSeatIndex) {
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
            this.onSeatCount(snapshot.maxSeats);
            this.cardVisualizer.applySnapshot(snapshot, localSeatIndex);
            this.gameUI.update();
        });

        this.countdownTimer = window.setInterval(() => {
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
        if (this.countdownTimer !== null) {
            window.clearInterval(this.countdownTimer);
            this.countdownTimer = null;
        }
        for (const unsubscribe of this.unsubscribers) {
            unsubscribe();
        }
        this.unsubscribers.length = 0;
        Logger.debug("[OnlineController] Disposed.");
    }

    private currentLocalSeatIndex(): number | null {
        return this.onlineClient.getPrivateState()?.seatIndex ?? null;
    }
}
