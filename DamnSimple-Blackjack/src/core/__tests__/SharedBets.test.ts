import {
    ChipBets,
    hasUndecidedBets,
    readableStakes,
    SharedBetState,
    stakeCents,
    takeStakes,
    withSeatBets,
} from "../SharedBets";

const isBetId = (id: string): boolean => id === "red" || id === "black";
const TABLE: SharedBetState = { bets: { a: { red: 10, black: 5 } }, lastRound: null };

describe("shared bets", () => {
    it("moves only the difference when a seat changes its bets", () => {
        const step = takeStakes<ChipBets, SharedBetState>(TABLE, "a", { red: 20, black: 0 }, 700, {
            isBetId,
            smallestBet: 5,
        });
        expect(step).toEqual({ ok: true, balanceCents: 200, state: { ...TABLE, bets: { a: { red: 20 } } } });
        expect(takeStakes<ChipBets, SharedBetState>(TABLE, "a", { red: 23 }, 700, { isBetId, smallestBet: 5 })).toEqual(
            {
                ok: false,
                error: "INSUFFICIENT_FUNDS",
            },
        );
    });

    it("counts a seat's stake, and knows whether any bet is undecided", () => {
        expect(stakeCents(TABLE, "a")).toBe(1500);
        expect(stakeCents(TABLE, "b")).toBe(0);
        expect(hasUndecidedBets(TABLE)).toBe(true);
        expect(hasUndecidedBets({ bets: { a: {} }, lastRound: null })).toBe(false);
    });

    it("leaves out a seat without bets, and leaves the others alone", () => {
        const both = withSeatBets(TABLE.bets, "b", { red: 5 });
        expect(both).toEqual({ a: { red: 10, black: 5 }, b: { red: 5 } });
        expect(withSeatBets(both, "a", {})).toEqual({ b: { red: 5 } });
    });

    it("adds up the stakes that can still be read from a broken save", () => {
        const saved = { a: { red: 10, black: -5, green: 7 }, b: "all of it", c: { black: "5" }, d: { red: 1e15 } };
        expect(readableStakes(saved, isBetId)).toEqual({ a: 1000, c: 0, d: 0 });
        for (const broken of [null, undefined, "bets", [{ red: 5 }]]) {
            expect(readableStakes(broken, isBetId)).toEqual({});
        }
    });
});
