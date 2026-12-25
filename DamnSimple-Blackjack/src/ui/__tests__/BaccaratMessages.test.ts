import { baccaratMessage, BaccaratView, CoupOutcome, describeBaccarat } from "../BaccaratMessages";

const BETTING: BaccaratView = {
    phase: "betting",
    shownCents: 100_000,
    bets: {},
    chip: 5,
    spot: "player",
    outcome: null,
    canAdd: true,
    canDeal: false,
    isOutOfFunds: false,
};
const WIN: CoupOutcome = { winner: "banker", playerTotal: 4, bankerTotal: 7, netCents: 950 };
const LOSS: CoupOutcome = { winner: "player", playerTotal: 9, bankerTotal: 0, netCents: -3_000 };
const TIE: CoupOutcome = { winner: "tie", playerTotal: 6, bankerTotal: 6, netCents: 0 };
const ADVICE = "Out of chips. Use Reset Funds in Settings.";

const after = (outcome: CoupOutcome): BaccaratView => ({ ...BETTING, phase: "result", bets: { player: 10 }, outcome });

describe("baccaratMessage", () => {
    it.each<[string, BaccaratView, string]>([
        ["before a bet", BETTING, "Place your bets"],
        ["once there is a bet", { ...BETTING, bets: { tie: 5 } }, "Press Deal when you are ready"],
        ["while the cards come out", { ...BETTING, phase: "dealing" }, "No more bets"],
        ["after a win", after(WIN), "Banker wins, 7 to 4. You win $9.50!"],
        ["after a loss", after(LOSS), "Player wins, 9 to 0. You lose $30."],
        ["after a tie", after(TIE), "Tie, 6 all. You break even."],
        ["with nothing left to bet", { ...BETTING, isOutOfFunds: true }, ADVICE],
    ])("says what matters %s", (_when, view, text) => {
        expect(baccaratMessage(view, "$").text).toBe(text);
    });

    it("lights up only when the player comes out ahead", () => {
        expect([WIN, LOSS, TIE].map((outcome) => baccaratMessage(after(outcome), "$").tone)).toEqual([
            "win",
            "neutral",
            "neutral",
        ]);
    });
});

describe("describeBaccarat", () => {
    const say = (view: BaccaratView, previous: BaccaratView | null): string | null =>
        describeBaccarat(view, previous, "$");

    it("greets a player with the keys, and with the last coup if they were in the middle of one", () => {
        const keys = "Choose a chip with 1 to 4 and a spot with the arrow keys. Space bets, and Enter deals.";
        expect(say(BETTING, null)).toBe(`Baccarat. Funds $1000. ${keys}`);
        expect(say(after(TIE), null)).toBe(`Baccarat. Tie, 6 all. You break even. Funds $1000. ${keys}`);
        expect(say({ ...BETTING, shownCents: 50, isOutOfFunds: true }, null)).toBe(`Baccarat. Funds $0.50. ${ADVICE}`);
    });

    it("names each spot with what it pays and what is on it", () => {
        const bets = { banker: 25 };
        expect(say({ ...BETTING, spot: "tie" }, BETTING)).toBe("Tie. Pays 8 to 1. No bet.");
        expect(say({ ...BETTING, spot: "banker", bets }, { ...BETTING, bets })).toBe(
            "Banker. Pays 1 to 1, less 5%. Bet $25.",
        );
    });

    it("says each change to the bets, the chip and the funds", () => {
        expect(say({ ...BETTING, bets: { player: 5, tie: 5 } }, { ...BETTING, bets: { tie: 5 } })).toBe(
            "Player $5. Total $10.",
        );
        expect(say({ ...BETTING, chip: 100 }, BETTING)).toBe("$100 chip.");
        expect(say({ ...BETTING, shownCents: 5_000 }, BETTING)).toBe("Funds $50.");
        expect(say({ ...BETTING }, BETTING)).toBeNull();
    });

    it("gives nothing away while the cards come out, and then says how it went", () => {
        const dealing: BaccaratView = { ...BETTING, phase: "dealing" };
        expect(say(dealing, BETTING)).toBeNull();
        expect(say(after(WIN), dealing)).toBe("Banker wins, 7 to 4. You win $9.50! Funds $1000.");
        expect(say({ ...after(LOSS), shownCents: 0, isOutOfFunds: true }, dealing)).toBe(
            `Player wins, 9 to 0. You lose $30. Funds $0. ${ADVICE}`,
        );
    });

    it("asks for new bets once the table is cleared", () => {
        expect(say(BETTING, after(WIN))).toBe("Place your bets. Funds $1000.");
        expect(say({ ...BETTING, isOutOfFunds: true }, after(LOSS))).toBe(ADVICE);
    });
});
