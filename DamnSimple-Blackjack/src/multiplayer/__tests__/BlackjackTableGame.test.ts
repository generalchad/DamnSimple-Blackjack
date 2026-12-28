import { BLACKJACK_TABLE_GAME } from "../BlackjackTableGame";
import { ServerShoe } from "../ServerShoe";
import type { TableAction } from "../TableGame";

const IDS = { requestId: "q", roundId: "r-1", seatId: "s-1" };

describe("the Blackjack table", () => {
    it.each<TableAction>([
        { type: "place_bets", ...IDS, bets: { pass: 10 } },
        { type: "press_ready", ...IDS },
        { type: "pick_up_dice", ...IDS },
        { type: "throw_dice", ...IDS, toss: { direction: 0, strength: 1 } },
    ])("refuses $type, which belongs to another game", (action) => {
        const table = BLACKJACK_TABLE_GAME.createTable("table-1", null, {
            tableConfig: {},
            createShoe: () => ServerShoe.fromFixedDraws([], () => 0),
            randomInt: () => 0,
        });
        BLACKJACK_TABLE_GAME.seatGuest(table, "ann", "c-1", 0);
        const before = BLACKJACK_TABLE_GAME.serialize(table);

        const context = { balanceCents: 100_000, nowMs: 0, randomInt: () => 0 };
        const result = BLACKJACK_TABLE_GAME.act(table, "ann", action, context);

        expect(result).toMatchObject({ ok: false, code: "ILLEGAL_ACTION" });
        expect(BLACKJACK_TABLE_GAME.serialize(table)).toBe(before);
    });
});
