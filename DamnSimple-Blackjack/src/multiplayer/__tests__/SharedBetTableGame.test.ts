import { BACCARAT_ENGINE } from "../../games/baccarat/rules/BaccaratEngine";
import { settleSeat } from "../../games/baccarat/rules/BaccaratTableEngine";
import { createSharedBetTableGame } from "../SharedBetTableGame";
import { SimulatedTable, STARTING_CENTS } from "./simulatedTable";

const BACCARAT_TABLE_GAME = createSharedBetTableGame({
    engine: BACCARAT_ENGINE,
    roundDisplayMs: 6_000,
    toPublic: ({ bets, lastRound, winners }) => ({ bets, lastRound, winners }),
});

function newTable() {
    const table = new SimulatedTable(BACCARAT_TABLE_GAME, () => 0);
    table.sit("ann");
    table.sit("bob");
    return table;
}

describe("a game without dice on the shared tables", () => {
    it("deals as soon as betting closes, and settles every seat on the same cards", () => {
        const table = newTable();
        table.bet("ann", { player: 10 });
        table.bet("bob", { banker: 20 });
        table.wait(15_000);

        const { lastRound } = table.table.state;
        expect(table.snapshot).toMatchObject({ phase: "Betting", roundId: "r-2", thrower: null });
        for (const [guest, seatId] of [
            ["ann", "s-1"],
            ["bob", "s-2"],
        ]) {
            const stake = guest === "ann" ? 1_000 : 2_000;
            const results = Object.values(settleSeat(lastRound!, seatId, table.table.rules));
            const payout = results.reduce((sum, { payoutCents }) => sum + payoutCents, 0);
            expect(results).toHaveLength(1);
            expect(table.balanceOf(guest)).toBe(STARTING_CENTS - stake + payout);
        }
    });

    it("never shows the cards that are still to come", () => {
        const table = newTable();
        expect(table.table.state.shoe.length).toBeGreaterThan(0);
        expect(JSON.stringify(table.snapshot)).not.toContain("shoe");
        table.bet("ann", { player: 10 });
        table.wait(15_000);
        expect(JSON.stringify(table.events)).not.toContain("shoe");
    });

    it("has no dice to throw, and gives every bet back to a player who leaves", () => {
        const table = newTable();
        table.bet("ann", { player: 10 });
        const toss = { direction: 0, strength: 1 };
        expect(table.act("ann", { type: "throw_dice", toss })).toMatchObject({ ok: false, code: "WRONG_PHASE" });
        table.leave("ann");
        expect([table.seatIdOf("ann"), table.balanceOf("ann")]).toEqual([null, STARTING_CENTS]);
    });

    it("pays back bets that waited for a deal when the service stopped", () => {
        const table = newTable();
        table.bet("ann", { player: 10 });
        table.restart(1_000);
        table.tick();
        expect([table.balanceOf("ann"), table.stakeOf("ann")]).toEqual([STARTING_CENTS, 0]);
    });
});
