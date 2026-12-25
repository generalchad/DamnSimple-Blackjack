import { BACCARAT_BETS, DEFAULT_BACCARAT_RULES, oddsFor, settleBets } from "../BaccaratBets";
import { BaccaratState, dealRound, newBaccaratState, newShoe, placeBets, settleSeat } from "../BaccaratTableEngine";
import { PACK } from "../CardCodes";
import { Coup, winnerOf } from "../Coup";
import { readBaccaratState } from "../SavedBaccarat";

/** Repeatable, and spread well enough to shuffle with. */
function seededInt(seed: number): (max: number) => number {
    let state = seed;
    return (max) => {
        state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
        return Math.floor((state / 2 ** 32) * max);
    };
}

const PLAYER_WINS: Coup = { player: ["9h", "Kd"], banker: ["7h", "Kc"] };
const BANKER_WINS: Coup = { player: ["2h", "4d"], banker: ["7h", "Kc"] };
const BANKER_WINS_ON_SIX: Coup = { player: ["2h", "2d", "Kd"], banker: ["6h", "Kc"] };
const TIE: Coup = { player: ["6h", "Kd"], banker: ["3h", "3c"] };

function stateWith(shoe: string[]): BaccaratState {
    return { shoe: [...shoe, ...PACK], winners: [], bets: {}, lastRound: null };
}

function take(state: BaccaratState, seat: string, bets: Record<string, number>, cents: number) {
    const step = placeBets(state, seat, bets, cents);
    if (!step.ok) {
        throw new Error(step.error);
    }
    return step;
}

describe("Baccarat bets", () => {
    const ONE_EACH = Object.fromEntries(BACCARAT_BETS.map((bet) => [bet, 5]));
    const payouts = (coup: Coup, rules = DEFAULT_BACCARAT_RULES) =>
        Object.fromEntries(
            Object.entries(settleBets(ONE_EACH, coup, rules)).map(([bet, { payoutCents }]) => [bet, payoutCents]),
        );

    it("pays each bet to the cent, stake included", () => {
        const none = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
        expect(payouts(PLAYER_WINS)).toEqual({ ...none, player: 1000 });
        expect(payouts(BANKER_WINS)).toEqual({ ...none, banker: 975 });
        expect(payouts(BANKER_WINS_ON_SIX)).toEqual({ ...none, banker: 975, playerPair: 6000 });
        expect(payouts(TIE)).toEqual({ player: 500, banker: 500, tie: 4500, playerPair: 0, bankerPair: 6000 });
    });

    it("pays Banker evenly without commission, but half on a six", () => {
        const rules = { bankerPays: "half-on-six" } as const;
        expect(payouts(BANKER_WINS, rules).banker).toBe(1000);
        expect(payouts(BANKER_WINS_ON_SIX, rules).banker).toBe(750);
    });

    it("counts two cards of one rank as a pair, but not two different pictures or a third card", () => {
        const pays = (player: string[]) =>
            oddsFor("playerPair", { player, banker: TIE.banker }, DEFAULT_BACCARAT_RULES);
        expect(pays(["Kh", "Kd"])).not.toBeNull();
        expect(pays(["Kh", "Qh"])).toBeNull();
        expect(pays(["2h", "3h", "3d"])).toBeNull();
    });

    it("takes the 5% to the exact cent on any whole number of chips", () => {
        for (let chips = 5; chips <= 2000; chips++) {
            const { payoutCents } = settleBets({ banker: chips }, BANKER_WINS, DEFAULT_BACCARAT_RULES).banker!;
            expect(payoutCents).toBe(chips * 195);
        }
    });
});

describe("BaccaratTableEngine", () => {
    it("shuffles eight whole packs into a shoe", () => {
        const shoe = newShoe(seededInt(1));
        expect(shoe).toHaveLength(416);
        expect(PACK.every((card) => shoe.filter((other) => other === card).length === 8)).toBe(true);
        expect(shoe.slice(0, 52)).not.toEqual(PACK);
    });

    it("takes stakes, gives them back when bets change, and turns down what it cannot take", () => {
        const start = newBaccaratState(seededInt(1));
        const first = take(start, "a", { player: 10, tie: 5, banker: 0 }, 2000);
        expect(first.balanceCents).toBe(500);
        expect(first.state.bets).toEqual({ a: { player: 10, tie: 5 } });
        const second = take(first.state, "a", { banker: 20 }, first.balanceCents);
        expect(second).toMatchObject({ balanceCents: 0, state: { bets: { a: { banker: 20 } } } });
        expect(take(second.state, "a", {}, 0)).toMatchObject({ balanceCents: 2000, state: { bets: {} } });

        const refused = (bets: Record<string, number>) => placeBets(start, "a", bets, 2050);
        expect(refused({ player: 4 })).toEqual({ ok: false, error: "BELOW_MINIMUM" });
        expect(refused({ player: 10, banker: 11 })).toEqual({ ok: false, error: "INSUFFICIENT_FUNDS" });
        for (const bets of [{ dragon: 5 }, { player: 5.5 }, { player: -5 }, { player: NaN }, { player: 1e15 }]) {
            expect(refused(bets)).toEqual({ ok: false, error: "INVALID_BET" });
        }
    });

    it("settles several seats on the same cards, each on its own bets", () => {
        // Player 9 with a pair of nothing, Banker 7.
        let state = stateWith(["9h", "7h", "Kd", "Kc"]);
        state = take(state, "a", { player: 100 }, 10_000).state;
        state = take(state, "b", { banker: 50, tie: 5 }, 10_000).state;
        const { state: after, payoutsCents } = dealRound(state, DEFAULT_BACCARAT_RULES, seededInt(1));
        expect(payoutsCents).toEqual({ a: 20_000, b: 0 });
        expect(after).toMatchObject({ winners: ["player"], bets: {}, lastRound: { coup: PLAYER_WINS } });
        expect(after.shoe).toEqual(PACK);
        expect(settleSeat(after.lastRound!, "b", DEFAULT_BACCARAT_RULES).banker).toEqual({
            stakeCents: 5000,
            payoutCents: 0,
        });
        expect(settleSeat(after.lastRound!, "nobody", DEFAULT_BACCARAT_RULES)).toEqual({});
    });

    it("brings in a new shoe and a clean scoreboard before the cards can run out", () => {
        const spent: BaccaratState = { ...stateWith([]), shoe: PACK.slice(0, 19), winners: ["tie", "player"] };
        const fresh = dealRound(spent, DEFAULT_BACCARAT_RULES, seededInt(3)).state;
        expect(fresh.winners).toHaveLength(1);
        expect(fresh.shoe.length).toBeGreaterThanOrEqual(410);
        const enough = { ...spent, shoe: PACK.slice(0, 20) };
        expect(dealRound(enough, DEFAULT_BACCARAT_RULES, seededInt(3)).state.winners).toHaveLength(3);
    });

    it("comes out near the known odds over many coups", () => {
        const randomInt = seededInt(20_261_225);
        let state = newBaccaratState(randomInt);
        const wins = { player: 0, banker: 0, tie: 0 };
        const coups = 60_000;
        for (let played = 0; played < coups; played++) {
            state = dealRound(state, DEFAULT_BACCARAT_RULES, randomInt).state;
            wins[winnerOf(state.lastRound!.coup)]++;
        }
        expect(wins.banker / coups).toBeCloseTo(0.4586, 1.9);
        expect(wins.player / coups).toBeCloseTo(0.4462, 1.9);
        expect(wins.tie / coups).toBeCloseTo(0.0952, 1.9);
    });
});

describe("readBaccaratState", () => {
    const randomInt = seededInt(5);
    const played = dealRound(
        take(newBaccaratState(randomInt), "solo", { player: 25, tie: 5 }, 10_000).state,
        DEFAULT_BACCARAT_RULES,
        randomInt,
    ).state;
    const saved = () => JSON.parse(JSON.stringify(played)) as BaccaratState;

    it("brings back a saved table", () => {
        expect(readBaccaratState(saved(), randomInt)).toEqual(played);
    });

    it.each([null, undefined, "table", 7, [], {}, { shoe: ["1x"], winners: [] }, { shoe: "Kh", winners: [] }])(
        "starts afresh from %j",
        (broken) => {
            expect(readBaccaratState(broken, randomInt)).toMatchObject({ winners: [], bets: {}, lastRound: null });
            expect(readBaccaratState(broken, randomInt).shoe).toHaveLength(416);
        },
    );

    it("drops only the round when the round cannot be right", () => {
        const { coup, bets } = played.lastRound!;
        const broken = [
            { coup: { ...coup, player: coup.player.slice(0, 1) }, bets },
            { coup: { ...coup, banker: [...coup.banker, "Kh", "Kh"] }, bets },
            { coup: { ...coup, player: ["Zz", ...coup.player.slice(1)] }, bets },
            { coup: null, bets },
            { coup, bets: { solo: { player: -5 } } },
            { coup, bets: { solo: { dragon: 5 } } },
            { coup, bets: { solo: "all of it" } },
        ];
        for (const lastRound of broken) {
            expect(readBaccaratState({ ...saved(), lastRound }, randomInt)).toEqual({ ...played, lastRound: null });
        }
    });

    it("clears a scoreboard it cannot read", () => {
        expect(readBaccaratState({ ...saved(), winners: ["player", "dragon"] }, randomInt).winners).toEqual([]);
    });
});
