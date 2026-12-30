import { RandomInt } from "../../../../core/RandomInt";
import { newSlotState, playSlot, readSlotState, SlotState } from "../SlotEngine";
import { CLASSIC_SLOT, findSlotMachine, VIDEO_SLOT } from "../SlotMachines";

/** The last stop puts three atoms on the classic machine's line, which pays 1,000 times the stake. */
const JACKPOT: RandomInt = (max) => max - 1;
const noChance: RandomInt = () => {
    throw new Error("This action must not draw anything.");
};
const SPIN = { type: "spin" } as const;

describe("playSlot", () => {
    it("takes the stake and pays the win in one step", () => {
        const state: SlotState = { stakeChips: 5, lastSpin: null };
        expect(playSlot(CLASSIC_SLOT, state, SPIN, 1_050, JACKPOT)).toMatchObject({
            ok: true,
            balanceCents: 1_050 - 500 + 500_000,
            state: { stakeChips: 5, lastSpin: { stakeChips: 5, stops: [31, 31, 31] } },
            result: { payoutCents: 500_000 },
        });
    });

    it("spins with the last of a balance, but not with less than the stake", () => {
        const state: SlotState = { stakeChips: 5, lastSpin: null };
        expect(playSlot(CLASSIC_SLOT, state, SPIN, 500, () => 2)).toMatchObject({ ok: true });
        expect(playSlot(CLASSIC_SLOT, state, SPIN, 499, noChance)).toEqual({ ok: false, error: "INSUFFICIENT_FUNDS" });
    });

    it("changes the stake without touching the balance or the last spin", () => {
        const lastSpin = { stakeChips: 1, stops: [0, 0, 0] };
        const action = { type: "chooseStake", stakeChips: 25 } as const;
        expect(playSlot(CLASSIC_SLOT, { stakeChips: 1, lastSpin }, action, 700, noChance)).toEqual({
            ok: true,
            state: { stakeChips: 25, lastSpin },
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

describe("readSlotState", () => {
    it.each([CLASSIC_SLOT, VIDEO_SLOT])("reads back what $name saved", (machine) => {
        const step = playSlot(machine, { stakeChips: 25, lastSpin: null }, SPIN, 10_000, () => 3);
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
        expect(readSlotState(CLASSIC_SLOT, saved)).toEqual({ stakeChips: 1, lastSpin: null });
    });

    it("keeps a good stake beside a bad spin", () => {
        expect(readSlotState(CLASSIC_SLOT, { stakeChips: 25, lastSpin: 1 })).toEqual({
            stakeChips: 25,
            lastSpin: null,
        });
    });
});

describe("findSlotMachine", () => {
    it("finds a machine by its id, and says so when there is none", () => {
        expect(findSlotMachine("slots-video")).toBe(VIDEO_SLOT);
        expect(() => findSlotMachine("blackjack")).toThrow("no slot machine called blackjack");
    });
});
