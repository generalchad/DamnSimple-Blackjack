import type { MatchEngine } from "../core/Match";
import type { RandomInt } from "../core/RandomInt";
import type { RuleSet } from "../core/RuleOptions";
import type { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import type { MatchDeed } from "../multiplayer/MatchProtocol";
import type { MatchTable } from "../multiplayer/MatchTable";
import { createMatchTableGame } from "../multiplayer/MatchTableGame";
import type { TableAction } from "../multiplayer/TableGame";
import { isRecord } from "../utils/isRecord";
import { MatchSession } from "./MatchSession";

const GUEST = "solo";
const CONNECTION = "page";

/** What the session needs of the browser's clock. */
export interface MatchTimers {
    setTimeout(callback: () => void, delayMs: number): unknown;
    clearTimeout(handle: unknown): void;
    now(): number;
}

function noShoe(): never {
    throw new Error("Matches have no cards.");
}

/** A match against the computer. It runs the server's own table in the page, without a clock, and saves it. */
export class SoloMatchSession<
    State extends object,
    Move extends object,
    Rules extends RuleSet<Rules>,
> extends MatchSession<State, Move, Rules> {
    public readonly connection = null;
    protected readonly isBusy = false;
    private readonly game;
    private solo: MatchTable<State, Rules>;
    private timer: unknown = null;

    constructor(
        engine: MatchEngine<State, Move, Rules>,
        private readonly storage: CasinoWalletStorage,
        private readonly randomInt: RandomInt,
        private readonly timers: MatchTimers,
    ) {
        super(engine);
        this.game = createMatchTableGame(engine, { hasClock: false });
        this.solo = this.load() ?? this.newTable(null);
        this.game.seatGuest(this.solo, GUEST, CONNECTION, timers.now());
        this.show();
        this.schedule();
    }

    public get seatId(): string {
        return this.solo.seats.find(({ guestId }) => guestId === GUEST)?.seatId ?? "";
    }

    public get nowMs(): number {
        return this.timers.now();
    }

    protected perform(deed: MatchDeed): void {
        const roundId = this.table?.roundId ?? "none";
        const action = { ...deed, requestId: "page", roundId, seatId: this.seatId } as TableAction;
        const context = { balanceCents: 0, nowMs: this.nowMs, randomInt: this.randomInt };
        this.take(this.game.act(this.solo, GUEST, action, context));
    }

    /** Begins again with the same rules and the same company. */
    public override stopMatch(): void {
        this.solo = this.newTable(this.solo);
        this.show();
        this.save();
        this.schedule();
        this.listener?.onRestore();
    }

    public leave(): void {}

    public dispose(): void {
        if (this.timer !== null) {
            this.timers.clearTimeout(this.timer);
            this.timer = null;
        }
        this.listener = null;
    }

    private newTable(like: MatchTable<State, Rules> | null): MatchTable<State, Rules> {
        const { game, engine, randomInt } = this;
        const nowMs = this.timers.now();
        const table = game.createTable(GUEST, null, { tableConfig: {}, createShoe: noShoe, randomInt });
        table.rules = like?.rules ?? table.rules;
        game.seatGuest(table, GUEST, CONNECTION, nowMs);
        const ids = { requestId: "page", roundId: "none", seatId: table.seats[0].seatId! };
        for (let seatIndex = 1; seatIndex < engine.mostPlayers; seatIndex++) {
            const level = like?.seats[seatIndex].computer ?? (seatIndex < engine.fewestPlayers ? "easy" : null);
            if (level !== null) {
                const action = { type: "match_computer", ...ids, seatIndex, level } as const;
                game.act(table, GUEST, action, { balanceCents: 0, nowMs, randomInt });
            }
        }
        return table;
    }

    private load(): MatchTable<State, Rules> | null {
        const saved = this.storage.loadRound(this.engine.id);
        if (!isRecord(saved)) {
            return null;
        }
        try {
            const table = this.game.deserialize(JSON.stringify(saved), this.randomInt);
            this.game.prepareForReconnect(table, this.timers.now());
            return table.seats.some(({ guestId }) => guestId === GUEST) ? table : null;
        } catch {
            // An older or edited save. A new match costs the player nothing.
            return null;
        }
    }

    private save(): void {
        this.storage.saveRound(this.engine.id, JSON.parse(this.game.serialize(this.solo)));
    }

    private show(): void {
        this.table = this.game.buildPublicSnapshot(this.solo, this.timers.now());
    }

    private take(result: ReturnType<ReturnType<typeof createMatchTableGame<State, Move, Rules>>["act"]>): void {
        if (!result.ok) {
            this.listener?.onRefuse(result.message);
            return;
        }
        this.save();
        this.schedule();
        // The table changes in place, and whoever is shown a move needs it as it was.
        result.events.forEach((event) => this.follow(event));
    }

    private schedule(): void {
        if (this.timer !== null) {
            this.timers.clearTimeout(this.timer);
            this.timer = null;
        }
        const dueMs = this.game.computeNextDeadlineMs(this.solo);
        if (dueMs !== null) {
            this.timer = this.timers.setTimeout(
                () => {
                    this.timer = null;
                    this.take(this.game.advanceTimers(this.solo, this.timers.now(), this.randomInt));
                },
                Math.max(0, dueMs - this.timers.now()),
            );
        }
    }
}
