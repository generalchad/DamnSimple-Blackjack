import { awardPots, buildPots, Contribution } from "../PotManager";

const SEATS = 6;
const bet = (seat: number, cents: number, folded = false): Contribution => ({ seat, cents, folded });
const total = (values: Iterable<number>): number => [...values].reduce((sum, cents) => sum + cents, 0);

describe("building pots", () => {
    it("makes one pot when every bet is matched, with folded money in it", () => {
        expect(buildPots([bet(0, 500), bet(1, 500), bet(2, 200, true)])).toEqual({
            pots: [{ cents: 1_200, eligibleSeats: [0, 1] }],
            uncalled: null,
        });
    });

    it("gives three all-ins of different sizes a main pot and two side pots", () => {
        const { pots, uncalled } = buildPots([bet(3, 1_000), bet(0, 2_500), bet(5, 4_000), bet(1, 4_000)]);
        expect(pots).toEqual([
            { cents: 4_000, eligibleSeats: [0, 1, 3, 5] },
            { cents: 4_500, eligibleSeats: [0, 1, 5] },
            { cents: 3_000, eligibleSeats: [1, 5] },
        ]);
        expect(uncalled).toBeNull();
    });

    it("returns the part of a bet nobody matched", () => {
        expect(buildPots([bet(0, 5_000), bet(1, 1_500), bet(2, 1_000, true)])).toEqual({
            pots: [{ cents: 4_000, eligibleSeats: [0, 1] }],
            uncalled: { seat: 0, cents: 3_500 },
        });
        expect(buildPots([bet(0, 1_000), bet(1, 0, true)])).toEqual({
            pots: [],
            uncalled: { seat: 0, cents: 1_000 },
        });
    });

    it("keeps money from folded players who bet more than anyone left in", () => {
        expect(buildPots([bet(0, 300), bet(1, 900, true), bet(2, 900, true)])).toEqual({
            pots: [{ cents: 2_100, eligibleSeats: [0] }],
            uncalled: null,
        });
        expect(buildPots([bet(0, 0), bet(1, 500, true), bet(2, 500, true)])).toEqual({
            pots: [{ cents: 1_000, eligibleSeats: [0] }],
            uncalled: null,
        });
    });

    it("leaves a player who has bet nothing out of pots others built", () => {
        expect(buildPots([bet(0, 0), bet(1, 500), bet(2, 500)]).pots).toEqual([
            { cents: 1_000, eligibleSeats: [1, 2] },
        ]);
        expect(buildPots([bet(0, 0), bet(1, 0)])).toEqual({ pots: [], uncalled: null });
    });

    it("refuses hands that cannot happen", () => {
        expect(() => buildPots([])).toThrow(/at least one player/);
        expect(() => buildPots([bet(0, 100, true)])).toThrow(/at least one player/);
        expect(() => buildPots([bet(0, 100), bet(0, 100)])).toThrow(/only contribute/);
        expect(() => buildPots([bet(0, 1.5), bet(1, 1)])).toThrow(RangeError);
    });
});

describe("awarding pots", () => {
    const { pots } = buildPots([bet(3, 1_000), bet(0, 2_500), bet(5, 4_000), bet(1, 4_000)]);

    it("lets the shortest stack win only the main pot", () => {
        const scores = new Map([
            [3, 900],
            [0, 800],
            [1, 700],
            [5, 600],
        ]);
        expect([...awardPots(pots, scores, 0, SEATS)]).toEqual([
            [3, 4_000],
            [0, 4_500],
            [1, 3_000],
        ]);
    });

    it("gives one player every pot they are in", () => {
        const scores = new Map([
            [3, 1],
            [0, 2],
            [1, 3],
            [5, 9],
        ]);
        expect([...awardPots(pots, scores, 0, SEATS)]).toEqual([[5, 11_500]]);
    });

    it.each([
        [0, [1, 3, 5]],
        [1, [3, 5, 1]],
        [2, [3, 5, 1]],
        [4, [5, 1, 3]],
        [5, [1, 3, 5]],
    ])("with the button on seat %i, gives odd cents in the order %j", (button, order) => {
        const pot = [{ cents: 1_001, eligibleSeats: [1, 3, 5] }];
        const tied = new Map(order.map((seat) => [seat, 7] as const));
        expect([...awardPots(pot, tied, button, SEATS)]).toEqual([
            [order[0], 334],
            [order[1], 334],
            [order[2], 333],
        ]);
    });

    it("splits each pot on its own", () => {
        const scores = new Map([
            [3, 5],
            [0, 5],
            [1, 4],
            [5, 4],
        ]);
        const won = awardPots(pots, scores, 2, SEATS);
        expect(Object.fromEntries(won)).toEqual({ 3: 2_000, 0: 6_500, 1: 1_500, 5: 1_500 });
    });

    it("needs no hand from a player who wins unopposed, but does from anyone sharing a pot", () => {
        expect([...awardPots([{ cents: 750, eligibleSeats: [4] }], new Map(), 0, SEATS)]).toEqual([[4, 750]]);
        expect(() => awardPots([{ cents: 750, eligibleSeats: [2, 4] }], new Map([[2, 1]]), 0, SEATS)).toThrow(/Seat 4/);
    });
});

describe("chips across random hands", () => {
    it("never creates or loses a cent, and nobody wins more than they could", () => {
        let state = 7;
        const random = (max: number): number => {
            state = (Math.imul(state, 48_271) >>> 0) % 2_147_483_647;
            return state % max;
        };
        for (let hand = 0; hand < 2_000; hand++) {
            const players = 2 + random(5);
            const contributions = Array.from({ length: players }, (_, seat) =>
                bet(seat, random(4) === 0 ? random(3) * 500 : random(20_000), seat !== 0 && random(3) === 0),
            );
            const scores = new Map(contributions.map(({ seat }) => [seat, random(4)] as const));
            const { pots, uncalled } = buildPots(contributions);
            const won = awardPots(pots, scores, random(SEATS), SEATS);

            const paidIn = total(contributions.map(({ cents }) => cents));
            expect(total(won.values()) + (uncalled?.cents ?? 0)).toBe(paidIn);
            for (const [seat, cents] of won) {
                const own = contributions[seat];
                expect(own.folded).toBe(false);
                const dead = contributions.filter(({ folded, cents: put }) => folded && put > own.cents);
                const matched = total(contributions.map((other) => Math.min(other.cents, own.cents)));
                expect(cents).toBeLessThanOrEqual(matched + total(dead.map(({ cents: put }) => put - own.cents)));
            }
        }
    });
});
