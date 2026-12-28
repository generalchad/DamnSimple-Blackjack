import { chipsOnFelt } from "../FeltChips";

describe("the chips on a Craps table", () => {
    it("lie on the spot of their bet, with Odds beside it", () => {
        expect(chipsOnFelt({ pass: 10, passOdds: 20, "comeOdds-6": 5, "come-6": 5 }, {}, [])).toEqual({
            pass: { stake: 10, backing: 20, winnings: 0, others: 0 },
            "come-6": { stake: 5, backing: 5, winnings: 0, others: 0 },
        });
    });

    it("show what a roll paid, and no longer what it took", () => {
        const results = {
            pass: { stakeCents: 1_000, payoutCents: 2_000, keptCents: 0 },
            field: { stakeCents: 500, payoutCents: 0, keptCents: 0 },
            "place-6": { stakeCents: 1_200, payoutCents: 1_400, keptCents: 1_200 },
        } as const;
        expect(chipsOnFelt({ "place-6": 12 }, results, [])).toEqual({
            pass: { stake: 10, backing: 0, winnings: 10, others: 0 },
            "place-6": { stake: 12, backing: 0, winnings: 14, others: 0 },
        });
    });

    it("add up what everyone else has on a spot, Odds and all", () => {
        expect(
            chipsOnFelt({ pass: 5 }, {}, [
                { pass: 10, passOdds: 20 },
                { pass: 5, field: 25 },
            ]),
        ).toEqual({
            pass: { stake: 5, backing: 0, winnings: 0, others: 35 },
            field: { stake: 0, backing: 0, winnings: 0, others: 25 },
        });
    });
});
