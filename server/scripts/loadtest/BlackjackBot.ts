import { chipsToCents, maxWholeChipBet } from "../../../DamnSimple-Blackjack/src/core/Money";
import { applyEventToSnapshot } from "../../../DamnSimple-Blackjack/src/multiplayer/OnlineSnapshotReducer";
import type {
    BlackjackViews,
    PrivatePlayerState,
    PublicSeatView,
    PublicTableSnapshot,
    TableEvent,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { ActionMessage, LoadBot } from "./LoadBot";

const MIN_BET_CHIPS = 10;
const MAX_BET_CHIPS = 50;
const HIT_BELOW_SCORE = 17;
const SPLIT_CHANCE = 0.75;
const DOUBLE_CHANCE = 0.25;
const INSURANCE_CHANCE = 0.3;

interface LiveRound {
    readonly tableId: string;
    readonly roundId: string;
    readonly balanceBeforeCents: number;
}

/** Winnings minus stakes for one settled seat, from the figures the server broadcast. */
function netCentsOf(seat: PublicSeatView): number {
    const handsNet = seat.hands.reduce(
        (total, hand) => total + (hand.payoutCents ?? 0) - chipsToCents(hand.betChips),
        0,
    );
    return handsNet + (seat.insurancePayoutCents ?? 0) - seat.insuranceCents;
}

/** Plays Blackjack by simple rules, with some luck in it so that every choice comes up. */
export class BlackjackBot extends LoadBot<BlackjackViews> {
    private dropPlan: "afterBet" | "onTurn" | null = null;
    private liveRound: LiveRound | null = null;

    protected handleSnapshot(snapshot: PublicTableSnapshot): void {
        this.snapshot = snapshot;
        if (snapshot.phase === "Settlement") {
            this.observeSettlement(snapshot.roundId, snapshot.seats);
        } else if (this.liveRound !== null && snapshot.roundId !== this.liveRound.roundId) {
            this.liveRound = null;
            this.roundsPlayed += 1;
            this.options.stats.missedSettlements += 1;
        }
    }

    protected handleEvent(event: TableEvent): void {
        if (this.snapshot !== null) {
            this.snapshot = applyEventToSnapshot(this.snapshot, event);
        }
        if (event.type === "round_settled") {
            this.observeSettlement(event.roundId, event.seats);
        }
    }

    protected handleAccepted(type: ActionMessage["type"]): void {
        if (type === "place_bet" && this.dropPlan === "afterBet") {
            this.drop();
        }
    }

    protected handleRefused(type: ActionMessage["type"] | undefined): void {
        if (type === "place_bet") {
            this.liveRound = null;
        }
    }

    protected decide(): void {
        if (!this.isFree || this.privateState === null) {
            return;
        }
        if (this.roundsPlayed >= this.options.rounds) {
            this.finishStage();
            return;
        }
        const legal = this.privateState.legalActions;
        if (legal.canBet) {
            this.placeBet(this.privateState);
        } else if (legal.canPass) {
            // Betting is open but the balance is below the table minimum.
            this.options.stats.wentBroke += 1;
            this.finishStage();
        } else if (legal.canDeclineInsurance) {
            const isTaking = legal.canTakeInsurance && Math.random() < INSURANCE_CHANCE;
            this.actOnHand(isTaking ? "take_insurance" : "decline_insurance");
        } else if (legal.canStand) {
            this.takeTurn(this.privateState);
        }
    }

    private drop(): void {
        this.dropPlan = null;
        this.dropConnection();
    }

    private observeSettlement(roundId: string, seats: readonly PublicSeatView[]): void {
        const round = this.liveRound;
        const seat = seats.find((candidate) => candidate.seatId === this.privateState?.seatId);
        if (round === null || round.roundId !== roundId || seat === undefined) {
            return;
        }
        const netCents = netCentsOf(seat);
        this.liveRound = null;
        this.roundsPlayed += 1;
        this.expectedBalanceCents = round.balanceBeforeCents + netCents;
        this.options.stats.settlements.push({
            guestId: this.options.session.guestId,
            tableId: round.tableId,
            roundId,
            netCents,
        });
    }

    private placeBet(state: PrivatePlayerState): void {
        if (state.betDecisionId === null || this.snapshot === null) {
            this.fail("may bet but has no betting decision id");
            return;
        }
        const limit = Math.min(MAX_BET_CHIPS, maxWholeChipBet(state.balanceCents));
        const betChips = MIN_BET_CHIPS + Math.floor(Math.random() * (limit - MIN_BET_CHIPS + 1));
        this.liveRound = {
            tableId: state.tableId,
            roundId: this.snapshot.roundId,
            balanceBeforeCents: state.balanceCents,
        };
        if (Math.random() < this.options.disconnectRate) {
            this.dropPlan = Math.random() < 0.5 ? "afterBet" : "onTurn";
        }
        this.sendAction({ type: "place_bet", decisionId: state.betDecisionId, betChips });
    }

    private takeTurn(state: PrivatePlayerState): void {
        if (this.dropPlan === "onTurn") {
            this.drop();
            return;
        }
        const legal = state.legalActions;
        const handId = this.snapshot?.actingHandId;
        const seat = this.snapshot?.seats.find((candidate) => candidate.seatId === state.seatId);
        const score = seat?.hands.find((hand) => hand.handId === handId)?.score ?? 0;
        if (legal.canSplit && Math.random() < SPLIT_CHANCE) {
            this.actOnHand("split");
        } else if (legal.canDouble && Math.random() < DOUBLE_CHANCE) {
            this.actOnHand("double_down");
        } else if (legal.canHit && score < HIT_BELOW_SCORE) {
            this.actOnHand("hit");
        } else {
            this.actOnHand("stand");
        }
    }

    private actOnHand(type: "take_insurance" | "decline_insurance" | "hit" | "stand" | "double_down" | "split"): void {
        const seat = this.snapshot?.seats.find((candidate) => candidate.seatId === this.privateState?.seatId);
        const isInsurance = type === "take_insurance" || type === "decline_insurance";
        const handId = isInsurance ? seat?.hands[0]?.handId : this.snapshot?.actingHandId;
        if (handId === undefined || handId === null) {
            this.fail(`has no hand for ${type}`);
            return;
        }
        this.sendAction({ type, handId });
    }
}
