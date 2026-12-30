import { RandomInt } from "../../../../core/RandomInt";
import { newSlotState, playSlot, readSlotState, SlotState } from "../SlotEngine";
import { CLASSIC_SLOT, findMechanicalSlot, TOUCH_SLOT, VIDEO_SLOT } from "../SlotMachines";

/** The last stop puts three atoms on the classic machine's line, which pays 1,000 times the stake. */
const JACKPOT: RandomInt = (max) => max - 1;
const noChance: RandomInt = () => {
    throw new Error("This action must not draw anything.");
};
const SPIN = { type: "spin" } as const;

describe("playSlot", () => {
    it("takes the stake and pays the win in one step", () => {
        const state: SlotState = { stakeChips: 5, lastSpin: null, freeSpins: null };
        expect(playSlot(CLASSIC_SLOT, state, SPIN, 1_050, JACKPOT)).toMatchObject({
            ok: true,
            balanceCents: 1_050 - 500 + 500_000,
            state: { stakeChips: 5, lastSpin: { stakeChips: 5, stops: [31, 31, 31] } },
            result: { payoutCents: 500_000 },
        });
    });

    it("spins with the last of a balance, but not with less than the stake", () => {
        const state: SlotState = { stakeChips: 5, lastSpin: null, freeSpins: null };
        expect(playSlot(CLASSIC_SLOT, state, SPIN, 500, () => 2)).toMatchObject({ ok: true });
        expect(playSlot(CLASSIC_SLOT, state, SPIN, 499, noChance)).toEqual({ ok: false, error: "INSUFFICIENT_FUNDS" });
    });

    it("changes the stake without touching the balance or the last spin", () => {
        const lastSpin = { stakeChips: 1, stops: [0, 0, 0], isFree: false };
        const action = { type: "chooseStake", stakeChips: 25 } as const;
        expect(playSlot(CLASSIC_SLOT, { stakeChips: 1, lastSpin, freeSpins: null }, action, 700, noChance)).toEqual({
            ok: true,
            state: { stakeChips: 25, lastSpin, freeSpins: null },
            balanceCents: 700,
            result: null,
        });
    });

    it.each([501, -1, 1.5, NaN])("refuses a stake of %p", (stakeChips) => {
        const action = { type: "chooseStake", stakeChips } as const;
        const step = playSlot(CLASSIC_SLOT, newSlotState(), action, 1_000, noChance);
        expect(step).toEqual({ ok: false, error: "INVALID_STAKE" });
    });

    it("does not spin for nothing, once every chip is taken back", () => {
        const step = playSlot(CLASSIC_SLOT, newSlotState(), { type: "chooseStake", stakeChips: 0 }, 1_000, noChance);
        const state = step.ok ? step.state : newSlotState();
        expect(state.stakeChips).toBe(0);
        expect(readSlotState(CLASSIC_SLOT, state)).toEqual(state);
        expect(playSlot(CLASSIC_SLOT, state, SPIN, 1_000, noChance)).toEqual({ ok: false, error: "INVALID_STAKE" });
    });

    it("never pays a balance past what can be counted exactly", () => {
        const step = playSlot(CLASSIC_SLOT, newSlotState(), SPIN, Number.MAX_SAFE_INTEGER, JACKPOT);
        expect(step).toMatchObject({ ok: true, balanceCents: Number.MAX_SAFE_INTEGER });
    });
});

describe("free spins", () => {
    /** Draws these stops, one spin after another. */
    const draws = (...spins: readonly (readonly number[])[]): RandomInt => {
        const left = spins.flat();
        return () => left.shift()!;
    };
    const moonStop = TOUCH_SLOT.reels.map((reel) => (reel.indexOf("moon") + reel.length - 1) % reel.length);
    /** Stops that show no moon on some reels. */
    const without = (from: number): number[] =>
        moonStop.map((stop, reel) => (reel < from ? stop : (stop + 10) % TOUCH_SLOT.reels[reel].length));
    const play = (state: SlotState, balanceCents: number, randomInt: RandomInt) => {
        const step = playSlot(TOUCH_SLOT, state, SPIN, balanceCents, randomInt);
        if (!step.ok) {
            throw new Error(step.error);
        }
        return step;
    };

    it("are won with a paid spin, cost nothing, and play the stake that won them", () => {
        const won = play({ stakeChips: 5, lastSpin: null, freeSpins: null }, 1_000, draws(without(3)));
        expect(won.state.freeSpins).toEqual({ left: 8, stakeChips: 5, played: 0, wonCents: 0 });
        // Not even a player with nothing left has to stop.
        const free = play(won.state, 0, draws(without(0)));
        expect(free.result?.isFree).toBe(true);
        expect(free.balanceCents).toBe(free.result?.payoutCents);
        expect(free.state).toMatchObject({
            stakeChips: 5,
            lastSpin: { stakeChips: 5, isFree: true },
            freeSpins: { left: 7, played: 1, wonCents: free.result?.payoutCents },
        });
    });

    it("win more of themselves, and end by themselves", () => {
        let state = play({ stakeChips: 1, lastSpin: null, freeSpins: null }, 1_000, draws(without(3))).state;
        state = play(state, 0, draws(without(4))).state;
        expect(state.freeSpins?.left).toBe(8 - 1 + 12);
        for (let left = 18; left >= 0; left--) {
            state = play(state, 0, draws(without(0))).state;
            expect(state.freeSpins?.left).toBe(left);
        }
        expect(state.freeSpins?.played).toBe(20);
        expect(playSlot(TOUCH_SLOT, state, SPIN, 0, noChance)).toEqual({ ok: false, error: "INSUFFICIENT_FUNDS" });
        expect(play(state, 100, draws(without(0))).state.freeSpins).toBeNull();
    });

    it("keep the stake as it is until they are over", () => {
        const { state } = play({ stakeChips: 1, lastSpin: null, freeSpins: null }, 1_000, draws(without(3)));
        const more = { type: "chooseStake", stakeChips: 500 } as const;
        expect(playSlot(TOUCH_SLOT, state, more, 100_000, noChance)).toEqual({ ok: false, error: "FREE_SPINS_LEFT" });
    });

    it("are all still there after a reload", () => {
        let { state } = play({ stakeChips: 25, lastSpin: null, freeSpins: null }, 10_000, draws(without(5)));
        for (let spun = 0; spun < 3; spun++) {
            expect(readSlotState(TOUCH_SLOT, JSON.parse(JSON.stringify(state)))).toEqual(state);
            state = play(state, 0, draws(without(0))).state;
        }
        expect(state.freeSpins?.left).toBe(17);
    });

    it.each([
        ["a number that is too small", { left: -1, stakeChips: 1, played: 0, wonCents: 0 }],
        ["part of a spin", { left: 1.5, stakeChips: 1, played: 0, wonCents: 0 }],
        ["a stake that the machine does not take", { left: 3, stakeChips: 501, played: 0, wonCents: 0 }],
        ["something missing", { left: 3, stakeChips: 1 }],
    ])("are not read from a save with %s", (_what, freeSpins) => {
        expect(readSlotState(TOUCH_SLOT, { stakeChips: 1, freeSpins }).freeSpins).toBeNull();
    });

    it("are never read for a machine that has none", () => {
        const freeSpins = { left: 9, stakeChips: 1, played: 0, wonCents: 0 };
        const lastSpin = { stakeChips: 1, stops: [0, 0, 0], isFree: true };
        expect(readSlotState(CLASSIC_SLOT, { stakeChips: 1, freeSpins, lastSpin })).toEqual(newSlotState());
    });
});

describe("readSlotState", () => {
    it.each([CLASSIC_SLOT, VIDEO_SLOT])("reads back what $name saved", (machine) => {
        const step = playSlot(machine, { stakeChips: 25, lastSpin: null, freeSpins: null }, SPIN, 10_000, () => 3);
        const state = step.ok ? step.state : null;
        expect(state?.lastSpin).not.toBeNull();
        expect(readSlotState(machine, JSON.parse(JSON.stringify(state)))).toEqual(state);
    });

    it.each([
        ["nothing", null],
        ["text", "spin"],
        ["an empty save", {}],
        ["a stake it does not take", { stakeChips: 501, lastSpin: { stakeChips: 501, stops: [0, 0, 0] } }],
        ["too few stops", { lastSpin: { stakeChips: 1, stops: [0, 0] } }],
        ["a stop off the strip", { lastSpin: { stakeChips: 1, stops: [0, 0, 32] } }],
        ["a stop that is no number", { lastSpin: { stakeChips: 1, stops: [0, 0, null] } }],
        ["stops that are no list", { lastSpin: { stakeChips: 1, stops: 3 } }],
    ])("starts afresh from %s", (_what, saved) => {
        expect(readSlotState(CLASSIC_SLOT, saved)).toEqual({ stakeChips: 1, lastSpin: null, freeSpins: null });
    });

    it("keeps a good stake beside a bad spin", () => {
        expect(readSlotState(CLASSIC_SLOT, { stakeChips: 25, lastSpin: 1 })).toEqual({
            stakeChips: 25,
            lastSpin: null,
            freeSpins: null,
        });
    });
});

describe("findMechanicalSlot", () => {
    it("finds a machine by its id, and says so when there is none", () => {
        expect(findMechanicalSlot("slots-video")).toBe(VIDEO_SLOT);
        expect(() => findMechanicalSlot("blackjack")).toThrow("no mechanical slot machine called blackjack");
    });
});
