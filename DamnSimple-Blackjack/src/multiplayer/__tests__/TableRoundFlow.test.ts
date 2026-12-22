import { Rank, Suit } from "../../game/Card";
import { GameResult } from "../../game/GameState";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { SeatActionErrorCode, TableEvent } from "../Protocol";
import { SerializedCard, ServerShoe } from "../ServerShoe";
import {
    advanceTimers,
    computeNextDeadlineMs,
    findSeatByGuest,
    markDisconnected,
    passBet,
    placeBet,
    requestLeave,
    seatGuest,
} from "../TableEngine";
import {
    TurnRequest,
    declineInsurance,
    playerDouble,
    playerHit,
    playerSplit,
    playerStand,
    takeInsurance,
} from "../TableRoundFlow";
import { InternalHand, InternalSeat, LedgerDelta, TableConfig, TableMutationResult, TableRecord } from "../TableTypes";
import { createEmptyTableRecord } from "../TableTypes";

const T0 = 1_000_000;
const STARTING_CENTS = 100_000;
const FILLER_CARDS = 120;
const SUITS: Record<string, Suit> = { h: Suit.Hearts, d: Suit.Diamonds, c: Suit.Clubs, s: Suit.Spades };

function card(code: string): SerializedCard {
    const suit = SUITS[code.slice(-1)];
    return { suit, rank: code.slice(0, -1) as Rank };
}

/** A shoe that deals the given cards first and then plain twos, so capacity checks never reshuffle it. */
function fixedShoe(codes: readonly string[]): ServerShoe {
    const filler = Array.from({ length: FILLER_CARDS }, () => card("2c"));
    return ServerShoe.fromFixedDraws([...codes.map(card), ...filler]);
}

type Ok = Extract<TableMutationResult, { ok: true }>;

class Harness {
    public readonly table: TableRecord;
    public nowMs = T0;
    public readonly balances = new Map<string, number>();
    public readonly events: TableEvent[] = [];
    public readonly deltas: LedgerDelta[] = [];

    public constructor(draws: readonly string[], config: Partial<TableConfig> = {}) {
        this.table = createEmptyTableRecord("t1", fixedShoe(draws), config);
    }

    public run(result: TableMutationResult): Ok {
        if (!result.ok) {
            throw new Error(`Unexpected ${result.code}: ${result.message}`);
        }
        this.events.push(...result.events);
        this.deltas.push(...result.ledgerDeltas);
        for (const delta of result.ledgerDeltas) {
            this.balances.set(delta.guestId, (this.balances.get(delta.guestId) ?? 0) + delta.deltaCents);
        }
        return result;
    }

    public join(guestId: string, balance = STARTING_CENTS): void {
        this.balances.set(guestId, balance);
        const result = seatGuest(this.table, guestId, `conn-${guestId}`, this.nowMs);
        if (!result.ok) {
            throw new Error(result.message);
        }
        this.run(result);
    }

    public seat(guestId: string): InternalSeat {
        const seat = findSeatByGuest(this.table, guestId);
        if (seat === null) {
            throw new Error(`${guestId} is not seated`);
        }
        return seat;
    }

    public hand(guestId: string, index = 0): InternalHand {
        return this.seat(guestId).hands[index];
    }

    public bet(guestId: string, chips: number): void {
        const seat = this.seat(guestId);
        this.run(
            placeBet(
                this.table,
                {
                    guestId,
                    seatId: seat.seatId as string,
                    roundId: this.table.roundId as string,
                    decisionId: seat.betDecisionId as string,
                    betChips: chips,
                },
                this.balances.get(guestId) as number,
                this.nowMs,
            ),
        );
    }

    /** Moves the clock to the next deadline and runs the timers. */
    public tick(): Ok {
        const next = computeNextDeadlineMs(this.table);
        if (next === null) {
            throw new Error("No deadline pending");
        }
        this.nowMs = Math.max(this.nowMs, next);
        return this.run(advanceTimers(this.table, this.nowMs));
    }

    public turn(guestId: string, handIndex = 0): TurnRequest {
        return {
            guestId,
            seatId: this.seat(guestId).seatId as string,
            roundId: this.table.roundId as string,
            handId: this.hand(guestId, handIndex).handId,
        };
    }

    public hit(guestId: string, handIndex = 0): Ok {
        return this.run(playerHit(this.table, this.turn(guestId, handIndex), this.nowMs));
    }

    public stand(guestId: string, handIndex = 0): Ok {
        return this.run(playerStand(this.table, this.turn(guestId, handIndex), this.nowMs));
    }

    public double(guestId: string, handIndex = 0): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(playerDouble(this.table, this.turn(guestId, handIndex), balance, this.nowMs));
    }

    public split(guestId: string, handIndex = 0): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(playerSplit(this.table, this.turn(guestId, handIndex), balance, this.nowMs));
    }

    public takeInsurance(guestId: string): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(takeInsurance(this.table, this.turn(guestId), balance, this.nowMs));
    }

    public declineInsurance(guestId: string): Ok {
        return this.run(declineInsurance(this.table, this.turn(guestId), this.nowMs));
    }

    /** Joins every guest, bets 10 chips each and runs the deal interval. */
    public startRound(guests: readonly string[], betChips = 10): void {
        guests.forEach((guest) => this.join(guest));
        guests.forEach((guest) => this.bet(guest, betChips));
        this.tick();
    }

    public cardDealtOrder(): (number | null)[] {
        return this.events.flatMap((event) => (event.type === "card_dealt" ? [event.seatIndex] : []));
    }
}

function expectRejected(result: TableMutationResult, code: SeatActionErrorCode): void {
    expect(result.ok).toBe(false);
    if (!result.ok) {
        expect(result.code).toBe(code);
    }
}

describe("dealing", () => {
    it("deals hole, player, upcard, player for one bettor, with the hole card face down", () => {
        const h = new Harness(["9s", "10h", "7d", "8c"]);
        h.join("a");
        h.bet("a", 10);

        expect(h.table.phase).toBe("Dealing");
        expect(h.cardDealtOrder()).toEqual([null, 0, null, 0]);
        expect(h.table.dealerCards.map((c) => c.faceUp)).toEqual([false, true]);
        expect(h.table.dealerCards[0]).toMatchObject({ suit: Suit.Spades, rank: Rank.Nine });
        expect(h.hand("a").cards.map((c) => c.rank)).toEqual([Rank.Ten, Rank.Eight]);
        const dealt = h.events.filter((event) => event.type === "card_dealt");
        expect(dealt[0]).toMatchObject({ card: { kind: "hidden" } });
        expect(JSON.stringify(dealt[0])).not.toContain("Spades");
        expect(h.table.phaseDeadlineMs).toBe(T0 + 4 * 120 + 400);
    });

    it("deals seven bettors in seat order", () => {
        const h = new Harness([]);
        const guests = ["a", "b", "c", "d", "e", "f", "g"];
        guests.forEach((guest) => h.join(guest));
        guests.forEach((guest) => h.bet(guest, 10));

        expect(h.cardDealtOrder()).toEqual([null, 0, 1, 2, 3, 4, 5, 6, null, 0, 1, 2, 3, 4, 5, 6]);
        expect(h.table.phaseDeadlineMs).toBe(T0 + 16 * 120 + 400);
    });

    it("keeps a player natural hidden and unpaid while the next seat acts", () => {
        const h = new Harness(["10s", "As", "9h", "6d", "Kh", "7c"]);
        h.startRound(["a", "b"]);

        expect(h.table.phase).toBe("PlayerTurns");
        expect(h.table.actingSeatIndex).toBe(1);
        expect(h.hand("a")).toMatchObject({ isBlackjack: true, isResolved: true, result: GameResult.InProgress });
        expect(h.table.dealerCards[0].faceUp).toBe(false);
        expect(h.deltas.filter((delta) => delta.kind === "hand_payout")).toHaveLength(0);
    });

    it("settles a natural and a loss atomically with the payout rules", () => {
        const h = new Harness(["10s", "As", "9h", "6d", "Kh", "7c"]);
        h.startRound(["a", "b"]);
        h.stand("b");

        expect(h.table.phase).toBe("Settlement");
        expect(h.table.dealerCards.map((c) => c.rank)).toEqual([Rank.Ten, Rank.Six, Rank.Two]);
        const payouts = h.deltas.filter((delta) => delta.kind === "hand_payout");
        expect(payouts).toHaveLength(1);
        expect(payouts[0]).toMatchObject({ guestId: "a", deltaCents: 2500 });
        expect(h.hand("a").result).toBe(GameResult.PlayerBlackjack);
        expect(h.hand("b").result).toBe(GameResult.DealerWins);
        expect(new Set(h.deltas.map((delta) => delta.entryId)).size).toBe(h.deltas.length);
    });

    it("draws no extra dealer cards when every hand is a natural", () => {
        const h = new Harness(["5s", "As", "6d", "Kh"]);
        h.startRound(["a"]);

        expect(h.table.phase).toBe("Settlement");
        expect(h.table.dealerCards).toHaveLength(2);
        expect(h.hand("a").payoutCents).toBe(2500);
    });

    it("opens the next betting window after the settlement display", () => {
        const h = new Harness(["5s", "As", "6d", "Kh"]);
        h.startRound(["a"]);
        const settledRound = h.table.roundId;

        h.tick();

        expect(h.table.phase).toBe("Betting");
        expect(h.table.roundId).not.toBe(settledRound);
        expect(h.seat("a").hands).toHaveLength(0);
    });
});

describe("insurance", () => {
    const ACE_UP = ["10s", "9h", "8h", "As", "7c", "8c"];

    it("opens one shared window and closes early once everyone decided", () => {
        const h = new Harness(ACE_UP);
        h.startRound(["a", "b"]);

        expect(h.table.phase).toBe("Insurance");
        expect(h.table.phaseDeadlineMs).toBe(h.nowMs + 10_000);
        expect(h.seat("a").insuranceDecision).toBe("pending");

        h.takeInsurance("a");
        expect(h.table.phase).toBe("Insurance");
        expect(h.deltas.filter((delta) => delta.kind === "insurance")).toMatchObject([
            { guestId: "a", deltaCents: -500 },
        ]);
        h.declineInsurance("b");

        expect(h.table.phase).toBe("PlayerTurns");
        expect(h.seat("a").insuranceDecision).toBe("taken");
        expect(h.seat("b").insuranceDecision).toBe("declined");
        expect(h.table.dealerCards[0].faceUp).toBe(false);
    });

    it("treats silence as a decline when the window times out", () => {
        const h = new Harness(ACE_UP);
        h.startRound(["a", "b"]);

        h.tick();

        expect(h.table.phase).toBe("PlayerTurns");
        expect(h.seat("a").insuranceDecision).toBe("declined");
        expect(h.deltas.filter((delta) => delta.kind === "insurance")).toHaveLength(0);
    });

    it("rejects a second decision and insurance without funds", () => {
        const h = new Harness(ACE_UP);
        h.join("a", 1000);
        h.join("b");
        h.bet("a", 10);
        h.bet("b", 10);
        h.tick();

        expectRejected(
            takeInsurance(h.table, h.turn("a"), h.balances.get("a") as number, h.nowMs),
            "INSUFFICIENT_FUNDS",
        );
        h.declineInsurance("b");
        expectRejected(declineInsurance(h.table, h.turn("b"), h.nowMs), "ILLEGAL_ACTION");
    });

    it("does not offer insurance to a natural or when the upcard is not an Ace", () => {
        const natural = new Harness(["10s", "As", "Ad", "Kh"]);
        natural.startRound(["a"]);
        expect(natural.table.phase).toBe("Settlement");

        const noAce = new Harness(["10s", "9h", "6d", "8c"]);
        noAce.startRound(["a"]);
        expect(noAce.table.phase).toBe("PlayerTurns");
    });

    it("declines pending insurance for a seat that leaves", () => {
        const h = new Harness(ACE_UP);
        h.startRound(["a", "b"]);
        h.declineInsurance("b");

        h.run(requestLeave(h.table, { guestId: "a", seatId: h.seat("a").seatId as string }, h.nowMs));

        expect(h.table.phase).toBe("PlayerTurns");
    });

    it("opens insurance for a bettor who disconnected during the deal and lets a reconnect decide", () => {
        const h = new Harness(["10s", "9h", "As", "7c"]);
        h.join("a");
        h.bet("a", 10);
        expect(h.table.phase).toBe("Dealing");
        h.run(markDisconnected(h.table, "a", "conn-a", h.nowMs));

        h.tick();

        expect(h.table.phase).toBe("Insurance");
        expect(h.seat("a").insuranceDecision).toBe("pending");
        const reconnect = seatGuest(h.table, "a", "conn-a-2", h.nowMs);
        expect(reconnect.ok).toBe(true);
        h.run(reconnect);
        h.takeInsurance("a");
        expect(h.seat("a").insuranceDecision).toBe("taken");
        expect(h.table.phase).toBe("PlayerTurns");
    });

    it("keeps insurance pending when a seat disconnects during the window", () => {
        const h = new Harness(ACE_UP);
        h.startRound(["a", "b"]);
        h.run(markDisconnected(h.table, "a", "conn-a", h.nowMs));
        h.declineInsurance("b");

        expect(h.table.phase).toBe("Insurance");
        expect(h.seat("a").insuranceDecision).toBe("pending");

        h.tick();

        expect(h.seat("a").insuranceDecision).toBe("declined");
        expect(h.table.phase).toBe("PlayerTurns");
    });

    it("declines insurance for a seat whose grace ran out before the deal ended", () => {
        const h = new Harness(["10s", "9h", "8h", "As", "7c", "8c"], { disconnectGraceMs: 0 });
        h.join("a");
        h.join("b");
        h.bet("a", 10);
        h.bet("b", 10);
        h.run(markDisconnected(h.table, "a", "conn-a", h.nowMs));

        h.tick();
        expect(h.seat("a").status).toBe("leaving");
        expect(h.table.phase).toBe("Dealing");
        h.tick();

        expect(h.seat("a").insuranceDecision).toBe("declined");
        expect(h.seat("b").insuranceDecision).toBe("pending");
    });
});

describe("dropping during your own turn", () => {
    const TURN_MS = 15_000;
    const GRACE_MS = 30_000;
    // Player a has 15 and player b has 17, so both turns wait for a decision.
    const TWO_OPEN_HANDS = ["9s", "10h", "10c", "7d", "5c", "7c"];

    const start = (): Harness => {
        const h = new Harness(TWO_OPEN_HANDS, { turnTimeoutMs: TURN_MS, disconnectGraceMs: GRACE_MS });
        h.startRound(["a", "b"]);
        expect(h.table.actingSeatIndex).toBe(h.seat("a").seatIndex);
        expect(h.table.phaseDeadlineMs).toBe(h.nowMs + TURN_MS);
        return h;
    };
    const drop = (h: Harness, guestId: string): void => {
        h.run(markDisconnected(h.table, guestId, h.seat(guestId).connectionId as string, h.nowMs));
    };
    const comeBack = (h: Harness, guestId: string, connectionId: string): void => {
        const result = seatGuest(h.table, guestId, connectionId, h.nowMs);
        expect(result.ok).toBe(true);
        h.run(result);
    };

    it("holds the turn for the grace time and tells the table the new deadline", () => {
        const h = start();
        h.nowMs += TURN_MS - 1;
        drop(h, "a");

        expect(h.table.phaseDeadlineMs).toBe(h.nowMs + GRACE_MS);
        expect(h.events.at(-1)).toMatchObject({ type: "phase_changed", phaseDeadlineMs: h.nowMs + GRACE_MS });

        h.nowMs += GRACE_MS - 1;
        h.run(advanceTimers(h.table, h.nowMs));
        comeBack(h, "a", "conn-a-2");
        h.hit("a");
        expect(h.hand("a").cards).toHaveLength(3);
    });

    it("gives extra time once a turn, however often the connection drops", () => {
        const h = start();
        drop(h, "a");
        const deadline = h.table.phaseDeadlineMs;

        h.nowMs += 5_000;
        comeBack(h, "a", "conn-a-2");
        h.nowMs += 5_000;
        drop(h, "a");
        comeBack(h, "a", "conn-a-3");

        expect(h.table.phaseDeadlineMs).toBe(deadline);
    });

    it("gives extra time to a player who returns before the drop was noticed", () => {
        const h = start();
        h.nowMs += TURN_MS - 1;
        comeBack(h, "a", "conn-a-2");
        expect(h.table.phaseDeadlineMs).toBe(h.nowMs + GRACE_MS);
    });

    it("gives nothing for joining again on the same connection", () => {
        const h = start();
        const deadline = h.table.phaseDeadlineMs;
        h.nowMs += 5_000;
        comeBack(h, "a", "conn-a");
        expect(h.table.phaseDeadlineMs).toBe(deadline);
    });

    it("does not slow the table when somebody else drops", () => {
        const h = start();
        const deadline = h.table.phaseDeadlineMs;
        h.nowMs += 5_000;
        drop(h, "b");
        expect(h.table.phaseDeadlineMs).toBe(deadline);
    });

    it("moves on when the player never comes back", () => {
        const h = start();
        drop(h, "a");
        h.tick();
        expect(h.table.actingSeatIndex).toBe(h.seat("b").seatIndex);
        expect(h.table.phaseDeadlineMs).toBe(h.nowMs + TURN_MS);
    });
});

describe("player turns", () => {
    it("busts a hand that takes a card over 21 and skips the dealer draw", () => {
        const h = new Harness(["9s", "10h", "7d", "6c", "10d"]);
        h.startRound(["a"]);
        h.hit("a");

        expect(h.table.phase).toBe("Settlement");
        expect(h.table.dealerCards).toHaveLength(2);
        expect(h.hand("a").result).toBe(GameResult.DealerWins);
        expect(h.deltas.filter((delta) => delta.kind === "hand_payout")).toHaveLength(0);
    });

    it("stands automatically on 21 and pays the win", () => {
        const h = new Harness(["9s", "5h", "7d", "6c", "10c"]);
        h.startRound(["a"]);
        h.hit("a");

        expect(h.table.phase).toBe("Settlement");
        expect(h.hand("a")).toMatchObject({ isResolved: true, result: GameResult.PlayerWins, payoutCents: 2000 });
    });

    it("resets the turn clock after a hit that leaves the hand open", () => {
        const h = new Harness(["9s", "2h", "7d", "3c", "2d"]);
        h.startRound(["a"]);
        h.nowMs += 5_000;

        h.hit("a");

        expect(h.table.phase).toBe("PlayerTurns");
        expect(h.table.phaseDeadlineMs).toBe(h.nowMs + 15_000);
    });

    it("rejects actions from the wrong seat, hand, round or phase", () => {
        const h = new Harness(["9s", "10h", "9d", "6c", "10d", "5h"]);
        h.join("a");
        h.join("b");
        expectRejected(
            playerHit(
                h.table,
                {
                    guestId: "a",
                    seatId: h.seat("a").seatId as string,
                    roundId: h.table.roundId as string,
                    handId: "h-1",
                },
                h.nowMs,
            ),
            "WRONG_PHASE",
        );
        h.bet("a", 10);
        h.bet("b", 10);
        h.tick();

        expectRejected(playerHit(h.table, h.turn("b"), h.nowMs), "NOT_YOUR_TURN");
        expectRejected(
            playerHit(h.table, { ...h.turn("a"), seatId: h.seat("b").seatId as string }, h.nowMs),
            "NOT_SEAT_OWNER",
        );
        expectRejected(playerHit(h.table, { ...h.turn("a"), handId: "h-999" }, h.nowMs), "UNKNOWN_HAND");
        expectRejected(playerHit(h.table, { ...h.turn("a"), roundId: "r-999" }, h.nowMs), "STALE_ROUND");
    });

    it("auto-stands the acting hand when the turn clock expires", () => {
        const h = new Harness(["10s", "10h", "6d", "6c"]);
        h.startRound(["a"]);
        expect(h.table.phase).toBe("PlayerTurns");

        h.tick();

        expect(h.table.phase).toBe("Settlement");
        expect(h.hand("a").isResolved).toBe(true);
    });
});

describe("double", () => {
    it("doubles the stake, draws one card and pays the doubled bet", () => {
        const h = new Harness(["10s", "5h", "7d", "6c", "9d"]);
        h.startRound(["a"]);

        h.double("a");

        expect(h.deltas.filter((delta) => delta.kind === "double")).toMatchObject([{ deltaCents: -1000 }]);
        expect(h.hand("a")).toMatchObject({ betChips: 20, isDoubled: true, result: GameResult.PlayerWins });
        expect(h.hand("a").payoutCents).toBe(4000);
        expect(h.balances.get("a")).toBe(STARTING_CENTS - 1000 - 1000 + 4000);
    });

    it("rejects a double without funds, after three cards or after a split when disallowed", () => {
        const poor = new Harness(["10s", "5h", "7d", "6c"]);
        poor.join("a", 1000);
        poor.bet("a", 10);
        poor.tick();
        expectRejected(
            playerDouble(poor.table, poor.turn("a"), poor.balances.get("a") as number, poor.nowMs),
            "INSUFFICIENT_FUNDS",
        );

        const threeCards = new Harness(["10s", "2h", "7d", "3c", "2d"]);
        threeCards.startRound(["a"]);
        threeCards.hit("a");
        expectRejected(
            playerDouble(threeCards.table, threeCards.turn("a"), 100_000, threeCards.nowMs),
            "ILLEGAL_ACTION",
        );

        const noDas = new Harness(["10s", "8h", "6d", "8c", "3d"], {
            rules: { ...DEFAULT_RULES_CONFIG, ALLOW_DOUBLE_AFTER_SPLIT: false },
        });
        noDas.startRound(["a"]);
        noDas.split("a");
        expectRejected(playerDouble(noDas.table, noDas.turn("a"), 100_000, noDas.nowMs), "ILLEGAL_ACTION");
    });
});

describe("split", () => {
    it("splits a pair, deals the replacement now and the second card when that hand acts", () => {
        const h = new Harness(["10s", "8h", "6d", "8c", "3d"]);
        h.startRound(["a"]);

        h.split("a");

        expect(h.seat("a").hands).toHaveLength(2);
        expect(h.hand("a", 0).cards.map((c) => c.rank)).toEqual([Rank.Eight, Rank.Three]);
        expect(h.hand("a", 1).cards).toHaveLength(1);
        expect(h.deltas.filter((delta) => delta.kind === "split")).toMatchObject([
            { handId: h.hand("a", 1).handId, deltaCents: -1000 },
        ]);

        h.stand("a", 0);

        expect(h.table.actingHandId).toBe(h.hand("a", 1).handId);
        expect(h.hand("a", 1).cards).toHaveLength(2);
    });

    it("allows splits up to the hand limit and no further", () => {
        const h = new Harness(["10s", "8h", "6d", "8c", "8d", "8s", "8h"]);
        h.startRound(["a"]);

        h.split("a", 0);
        h.split("a", 0);
        h.split("a", 0);

        expect(h.seat("a").hands).toHaveLength(4);
        expectRejected(playerSplit(h.table, h.turn("a", 0), 100_000, h.nowMs), "ILLEGAL_ACTION");
    });

    it("gives each split Ace one card, stands it and pays a 21 one to one", () => {
        const h = new Harness(["10s", "Ah", "7d", "Ac", "Kd", "Qs"]);
        h.startRound(["a"]);

        h.split("a");

        expect(h.table.phase).toBe("Settlement");
        expect(h.seat("a").hands.map((hand) => hand.cards.length)).toEqual([2, 2]);
        expect(h.seat("a").hands.map((hand) => hand.isBlackjack)).toEqual([false, false]);
        expect(h.seat("a").hands.map((hand) => hand.payoutCents)).toEqual([2000, 2000]);
    });

    it("deals a mandatory second card to a split hand of a seat that left", () => {
        const h = new Harness(["10s", "8h", "6d", "8c", "3d", "5s"]);
        h.startRound(["a"]);
        h.split("a");
        const seatId = h.seat("a").seatId as string;

        h.run(requestLeave(h.table, { guestId: "a", seatId }, h.nowMs));

        const settled = h.events.find((event) => event.type === "round_settled");
        expect(settled).toBeDefined();
        if (settled !== undefined && settled.type === "round_settled") {
            expect(settled.seats[0].hands.map((hand) => hand.cards.length)).toEqual([2, 2]);
        }
        expect(h.table.seats[0].seatId).toBeNull();
        expect(h.table.phase).toBe("Settlement");
    });
});

describe("dealer play", () => {
    function dealerHand(config: Partial<TableConfig>): Harness {
        const h = new Harness(["As", "10h", "6d", "9c"], config);
        h.startRound(["a"]);
        h.stand("a");
        return h;
    }

    it("stands on soft 17 by default and hits it when the rule is on", () => {
        const stands = dealerHand({ rules: { ...DEFAULT_RULES_CONFIG, DEALER_HITS_SOFT_17: false } });
        expect(stands.table.dealerCards).toHaveLength(2);

        const hits = dealerHand({ rules: { ...DEFAULT_RULES_CONFIG, DEALER_HITS_SOFT_17: true } });
        expect(hits.table.dealerCards).toHaveLength(3);
    });

    it("does not revive a busted hand when the dealer busts", () => {
        const h = new Harness(["10s", "10h", "10d", "6d", "6c", "Kc", "9s", "10c"]);
        h.startRound(["a", "b"]);
        h.hit("a");
        h.stand("b");

        expect(h.table.dealerCards.map((c) => c.rank)).toEqual([Rank.Ten, Rank.Six, Rank.Ten]);
        expect(h.hand("a").result).toBe(GameResult.DealerWins);
        expect(h.hand("b").result).toBe(GameResult.PlayerWins);
        expect(h.deltas.filter((delta) => delta.kind === "hand_payout").map((delta) => delta.guestId)).toEqual(["b"]);
    });
});

describe("departures and timers", () => {
    it("auto-stands a disconnected seat once its grace has passed", () => {
        const h = new Harness(["10s", "10h", "10d", "6d", "6c", "7c"], {
            disconnectGraceMs: 1_000,
            turnTimeoutMs: 60_000,
        });
        h.startRound(["a", "b"]);
        expect(h.table.actingSeatIndex).toBe(0);
        h.run(markDisconnected(h.table, "a", "conn-a", h.nowMs));

        h.tick();

        expect(h.seat("a").status).toBe("leaving");
        expect(h.hand("a").isResolved).toBe(true);
        expect(h.table.actingSeatIndex).toBe(1);
    });

    it("rejects passing outside the betting window", () => {
        const h = new Harness([]);
        h.join("a");
        h.bet("a", 10);
        expectRejected(
            passBet(
                h.table,
                {
                    guestId: "a",
                    seatId: h.seat("a").seatId as string,
                    roundId: h.table.roundId as string,
                    decisionId: "d-1",
                },
                h.nowMs,
            ),
            "WRONG_PHASE",
        );
    });
});
