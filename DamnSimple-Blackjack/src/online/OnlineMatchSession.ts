import type { MatchEngine } from "../core/Match";
import type { RuleSet } from "../core/RuleOptions";
import type { OnlineConnectionStatus } from "../game/TableSession";
import { MatchSession } from "../games/MatchSession";
import type { MatchClientMessage, MatchDeed, Pose } from "../multiplayer/MatchProtocol";
import type { MatchViews } from "../multiplayer/Protocol";
import type { OnlineClient } from "./OnlineClient";

/** A seat at the server's table, for any game that people play against each other. */
export class OnlineMatchSession<
    State extends object,
    Move extends object,
    Rules extends RuleSet<Rules>,
> extends MatchSession<State, Move, Rules> {
    private ownSeatId = "";
    /** The last thing asked for, until the server has done it or said no. */
    private requestId: string | null = null;
    /** Whether the table is new to the player, or was away, and nobody has heard that it is here. */
    private isRestoring = true;
    private readonly unsubscribers: readonly (() => void)[];

    constructor(
        engine: MatchEngine<State, Move, Rules>,
        private readonly client: OnlineClient<MatchViews>,
    ) {
        super(engine);
        this.unsubscribers = [
            client.onSnapshot((snapshot) => {
                this.takeTable(snapshot);
                this.requestId = null;
                this.isRestoring = true;
            }),
            client.onEvent((event) => {
                this.requestId = null;
                this.follow(event);
            }),
            client.onPrivateState(({ seatId }) => this.onPrivateState(seatId)),
            client.onActionError((_code, message, requestId) => this.onActionError(message, requestId)),
            client.onConnectionStateChanged(() => {
                this.requestId = null;
                this.listener?.onChange();
            }),
            client.onStateChange(() => this.listener?.onChange()),
            client.onPose((seatId, pose) => this.listener?.onPose(seatId, pose)),
        ];
    }

    public get seatId(): string {
        return this.ownSeatId;
    }

    public get connection(): OnlineConnectionStatus {
        return this.client.getConnectionStatus();
    }

    public get nowMs(): number {
        return this.client.getServerNowMs();
    }

    protected get isBusy(): boolean {
        return this.requestId !== null || this.connection !== "connected";
    }

    protected perform(deed: MatchDeed): void {
        const { table, seatId } = this;
        if (table !== null && !this.isBusy) {
            const { roundId } = table;
            this.requestId = this.client.sendAction(
                (requestId) => ({ ...deed, requestId, roundId, seatId }) as MatchClientMessage,
            );
        }
    }

    public override sendPose(pose: Pose): void {
        this.client.sendPose(pose);
    }

    public leave(): void {
        const { table, seatId } = this;
        if (seatId !== "") {
            const roundId = table?.roundId ?? "none";
            this.client.sendAction((requestId) => ({ type: "leave_table", requestId, roundId, seatId }));
        }
    }

    public dispose(): void {
        this.unsubscribers.forEach((unsubscribe) => unsubscribe());
        this.listener = null;
    }

    /** The server sends this after every change, and last. */
    private onPrivateState(seatId: string): void {
        this.ownSeatId = seatId;
        if (this.isRestoring) {
            this.isRestoring = false;
            this.listener?.onRestore();
        }
    }

    private onActionError(message: string, requestId: string | null): void {
        if (requestId !== null && requestId === this.requestId) {
            this.requestId = null;
            this.listener?.onRefuse(message);
        }
    }
}
