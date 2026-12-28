import { randomInt } from "node:crypto";
import { FARTHEST_TOSS_DIRECTION, HARDEST_TOSS } from "../../../DamnSimple-Blackjack/src/core/dice/Toss";
import { maxWholeChipBet } from "../../../DamnSimple-Blackjack/src/core/Money";
import { stakeCents, totalChips } from "../../../DamnSimple-Blackjack/src/core/SharedBets";
import { CrapsBets, SMALLEST_BET } from "../../../DamnSimple-Blackjack/src/games/craps/rules/CrapsBets";
import type { CrapsState } from "../../../DamnSimple-Blackjack/src/games/craps/rules/CrapsTableEngine";
import type { SharedBetViews } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import type {
    SharedBetEvent,
    SharedBetSnapshot,
} from "../../../DamnSimple-Blackjack/src/multiplayer/SharedBetProtocol";
import { applySharedBetEvent } from "../../../DamnSimple-Blackjack/src/multiplayer/SharedBetSnapshotReducer";
import { ActionMessage, LoadBot } from "./LoadBot";

/** Between rolls a bot takes about as long as a quick player. */
const MIN_THINK_MS = 1_000;
const MAX_THINK_MS = 3_000;
/** The other bots leave with bets on the table, which then play on without them. */
const PLAYS_OUT_CHANCE = 0.5;

function chance(probability: number): boolean {
    return Math.random() < probability;
}

/** What a player may add to the bets already on the table. */
function addBets(lying: CrapsBets, { point }: CrapsState): CrapsBets {
    if (point === null) {
        return { ...lying, [chance(0.7) ? "pass" : "dontPass"]: SMALLEST_BET + randomInt(16) };
    }
    return {
        ...lying,
        ...(lying.pass ? { passOdds: lying.pass * (1 + randomInt(3)) } : {}),
        ...(chance(0.4) ? { come: SMALLEST_BET } : {}),
        ...(chance(0.4) ? { "place-8": 12 } : {}),
        ...(chance(0.3) ? { field: SMALLEST_BET } : {}),
    };
}

/** Plays Craps: bets on most rolls, throws the dice when it has them, and now and then leaves with bets in play. */
export class CrapsBot extends LoadBot<SharedBetViews> {
    private thinkingRoundId: string | null = null;
    /** The round that the bot has had time to look at. */
    private seenRoundId: string | null = null;
    private betRoundId: string | null = null;
    private dropPlan: "afterBet" | "onTurn" | null = null;
    /** What the bot had on the table when the round began. */
    private stakeAtStartCents = 0;
    private readonly playsOut = chance(PLAYS_OUT_CHANCE);

    private get state(): CrapsState | null {
        return (this.snapshot?.state as CrapsState | undefined) ?? null;
    }

    private get seatId(): string {
        return this.privateState?.seatId ?? "";
    }

    protected handleSnapshot(snapshot: SharedBetSnapshot): void {
        const before = this.snapshot;
        this.snapshot = snapshot;
        if (before === null || before.roundId === snapshot.roundId) {
            return;
        }
        this.stakeAtStartCents = stakeCents(snapshot.state, this.seatId);
        if (stakeCents(before.state, this.seatId) > 0) {
            this.roundsPlayed += 1;
            this.options.stats.missedSettlements += 1;
        }
    }

    protected handleEvent(event: SharedBetEvent): void {
        if (this.snapshot === null) {
            return;
        }
        this.snapshot = applySharedBetEvent(this.snapshot, event);
        if (event.type === "round_played") {
            this.observeRound(event);
        }
    }

    protected handleAccepted(type: ActionMessage["type"]): void {
        if (type === "place_bets" && this.dropPlan === "afterBet") {
            this.drop();
        }
    }

    protected handleRefused(type: ActionMessage["type"] | undefined): void {
        if (type === "place_bets") {
            this.betRoundId = null;
        }
    }

    protected decide(): void {
        const { snapshot, privateState } = this;
        if (!this.isFree || snapshot === null || privateState === null) {
            return;
        }
        const { legalActions } = privateState;
        const isDone = this.roundsPlayed >= this.options.rounds;
        if (isDone && !(this.playsOut && legalActions.leaveRequiresWarning)) {
            this.finishStage();
        } else if (legalActions.canThrow) {
            this.throwDice(snapshot);
        } else if (legalActions.canPressReady && this.seenRoundId !== snapshot.roundId) {
            this.think(snapshot.roundId);
        } else if (legalActions.canPressReady && this.betRoundId !== snapshot.roundId && !isDone) {
            this.placeBets(snapshot.roundId, privateState.balanceCents);
        } else if (legalActions.canPressReady) {
            this.sendAction({ type: "press_ready" });
        }
    }

    private think(roundId: string): void {
        if (this.thinkingRoundId === roundId) {
            return;
        }
        this.thinkingRoundId = roundId;
        const delayMs = MIN_THINK_MS + Math.random() * (MAX_THINK_MS - MIN_THINK_MS);
        const wake = (): void => {
            this.seenRoundId = roundId;
            this.decide();
        };
        setTimeout(wake, delayMs / this.options.speed).unref();
    }

    private placeBets(roundId: string, balanceCents: number): void {
        const state = this.state as CrapsState;
        const lying: CrapsBets = state.bets[this.seatId] ?? {};
        const mostChips = maxWholeChipBet(balanceCents + stakeCents(state, this.seatId));
        if (mostChips < SMALLEST_BET) {
            this.options.stats.wentBroke += 1;
            this.finishStage();
            return;
        }
        const wanted = addBets(lying, state);
        this.betRoundId = roundId;
        if (chance(this.options.disconnectRate)) {
            this.dropPlan = chance(0.5) ? "afterBet" : "onTurn";
        }
        this.sendAction({ type: "place_bets", bets: totalChips(wanted) <= mostChips ? wanted : lying });
    }

    private throwDice({ thrower }: SharedBetSnapshot): void {
        if (this.dropPlan === "onTurn") {
            this.drop();
        } else if (thrower?.isHolding !== true) {
            this.sendAction({ type: "pick_up_dice" });
        } else {
            const direction = randomInt(-FARTHEST_TOSS_DIRECTION, FARTHEST_TOSS_DIRECTION + 1);
            this.sendAction({ type: "throw_dice", toss: { direction, strength: 1 + randomInt(HARDEST_TOSS) } });
        }
    }

    private drop(): void {
        this.dropPlan = null;
        this.dropConnection();
    }

    private observeRound({ roundId, state, payoutsCents }: Extract<SharedBetEvent, { type: "round_played" }>): void {
        const { seatId, privateState, options } = this;
        const thrown = (state as CrapsState).lastRound?.bets[seatId] ?? {};
        const thrownCents = stakeCents({ bets: { [seatId]: thrown }, lastRound: null }, seatId);
        const netCents = (payoutsCents[seatId] ?? 0) - (thrownCents - this.stakeAtStartCents);
        this.stakeAtStartCents = stakeCents(state, seatId);
        if (thrownCents === 0 || privateState === null) {
            return;
        }
        this.roundsPlayed += 1;
        this.expectedBalanceCents = privateState.balanceCents + (payoutsCents[seatId] ?? 0);
        if (netCents !== 0) {
            const { guestId } = options.session;
            options.stats.settlements.push({ guestId, tableId: privateState.tableId, roundId, netCents });
        }
    }
}
