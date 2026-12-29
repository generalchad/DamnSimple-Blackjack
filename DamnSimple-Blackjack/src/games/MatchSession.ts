import type { MatchEngine, MatchLevel } from "../core/Match";
import { readRules, RuleSet } from "../core/RuleOptions";
import type { OnlineConnectionStatus } from "../game/TableSession";
import type {
    MatchChoice,
    MatchDeed,
    MatchEvent,
    MatchSeatView,
    MatchSnapshot,
    Pose,
} from "../multiplayer/MatchProtocol";

/** A move that was made, with the match on both sides of it, so that it can be shown. */
export interface ShownMove<State, Move> {
    readonly seatId: string;
    readonly move: Move;
    readonly before: State;
    readonly after: State;
}

/** Hears what happens at a table, whether the player did it or not. */
export interface MatchListener<State, Move> {
    /** Seats, rules, the clock or the connection changed, or a match began or ended without a move. */
    onChange(): void;
    /** Somebody moved. The session already has the match as it is after it. */
    onMove(move: ShownMove<State, Move>): void;
    /** The table is here for the first time, or again after a break in which moves may have been missed. */
    onRestore(): void;
    /** The table did not take what the player last asked for. */
    onRefuse(message: string): void;
    /** Somebody else at the table moved their hands or feet. */
    onPose(seatId: string, pose: Pose): void;
}

/**
 * One player's place at a table where people play a match. The table is in the page or on the server, and whoever
 * draws it does not need to know which.
 */
export abstract class MatchSession<State extends object, Move extends object, Rules extends RuleSet<Rules>> {
    /** The table as the player sees it, or null until it is here. */
    protected table: MatchSnapshot | null = null;
    protected listener: MatchListener<State, Move> | null = null;

    constructor(public readonly engine: MatchEngine<State, Move, Rules>) {}

    public abstract get seatId(): string;
    /** Null for a table in the page. */
    public abstract get connection(): OnlineConnectionStatus | null;
    /** The time by the clock that the table goes by. */
    public abstract get nowMs(): number;
    /** Whether something the player asked for is still on its way. */
    protected abstract get isBusy(): boolean;
    protected abstract perform(deed: MatchDeed): void;
    /** Gives up the seat, for good. A match in the page is kept. */
    public abstract leave(): void;
    public abstract dispose(): void;

    /** Clears a match in the page away, so that a new one can begin. Online, only leaving does. */
    public stopMatch(): void {}

    /** Shows the others at the table what the player's figure is doing. In the page there is nobody to show it to. */
    public sendPose(_pose: Pose): void {}

    public listen(listener: MatchListener<State, Move>): void {
        this.listener = listener;
    }

    public get view(): MatchSnapshot | null {
        return this.table;
    }

    public get rules(): Rules {
        return readRules(this.engine.ruleList, this.table?.rules ?? null);
    }

    public get state(): State | null {
        return (this.table?.state ?? null) as State | null;
    }

    public get ownSeat(): MatchSeatView | null {
        return this.seatOf(this.seatId);
    }

    public seatOf(seatId: string | null): MatchSeatView | null {
        return this.table?.seats.find((seat) => seat.seatId === seatId) ?? null;
    }

    /** The player's number in the match, or null while they are not in one. */
    public get player(): number | null {
        const player = this.table?.players.indexOf(this.seatId) ?? -1;
        return player === -1 ? null : player;
    }

    public get isOnTurn(): boolean {
        return this.table?.phase === "Playing" && this.table.turnSeatId === this.seatId;
    }

    public get canMove(): boolean {
        return this.isOnTurn && !this.isBusy;
    }

    public get isHost(): boolean {
        return this.table?.phase === "Waiting" && this.table.hostSeatId === this.seatId;
    }

    /** Somebody who has been away so long that the player may choose what to do about it. */
    public get seatToDecideOn(): MatchSeatView | null {
        const { table, nowMs } = this;
        if (table?.phase !== "Playing" || this.player === null) {
            return null;
        }
        const isOverdue = ({ seatId, waitUntilMs }: MatchSeatView): boolean =>
            seatId !== this.seatId && table.players.includes(seatId) && waitUntilMs !== null && waitUntilMs <= nowMs;
        return table.seats.find(isOverdue) ?? null;
    }

    /** False if the player cannot move now. */
    public move(move: Move): boolean {
        if (!this.canMove) {
            return false;
        }
        this.perform({ type: "match_move", move });
        return true;
    }

    public pressReady(): void {
        this.perform({ type: "press_ready" });
    }

    public changeRules(rules: Rules): void {
        this.perform({ type: "match_rules", rules });
    }

    public seatComputer(seatIndex: number, level: MatchLevel | null): void {
        this.perform({ type: "match_computer", seatIndex, level });
    }

    public choose(absentSeatId: string, choice: MatchChoice): void {
        this.perform({ type: "match_choice", absentSeatId, choice });
    }

    /** A match that stands as it did stays the same object, so that nobody's aim is lost when a seat changes. */
    protected takeTable(next: MatchSnapshot): void {
        const { table } = this;
        const isSame = table !== null && table.tableId === next.tableId && table.roundId === next.roundId;
        this.table = isSame && table.state !== null && next.state !== null ? { ...next, state: table.state } : next;
    }

    /** Takes in what the table told everyone, and passes it on. */
    protected follow({ table, played, seq, tableId, serverNowMs }: MatchEvent): void {
        const before = this.state;
        this.takeTable({ ...table, seq, tableId, serverNowMs });
        const after = this.state;
        if (played !== null && before !== null && after !== null) {
            const { seatId, move } = played;
            this.listener?.onMove({ seatId, move: move as Move, before, after });
        }
        this.listener?.onChange();
    }
}
