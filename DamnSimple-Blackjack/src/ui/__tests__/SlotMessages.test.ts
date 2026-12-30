import { CLASSIC_SLOT } from "../../games/slots/rules/SlotMachines";
import { evaluateStops } from "../../games/slots/rules/SlotSpin";
import { describeSlot, slotMessage, SlotView } from "../SlotMessages";

const JACKPOT = evaluateStops(CLASSIC_SLOT, 1, [31, 31, 31]);
const LOSS = evaluateStops(CLASSIC_SLOT, 1, [0, 0, 1]);
const ROUND = { left: 8, stakeChips: 1, played: 0, wonCents: 0 };
const MOONS = { ...LOSS, freeSpins: 8 };
const RESTING: SlotView = {
    machineName: "Lucky Atom",
    shownCents: 100_000,
    stakeChips: 1,
    isSpinning: false,
    lastSpin: null,
    freeSpins: null,
    hint: "Place your bet and pull",
    canSpin: true,
    isOutOfFunds: false,
};
const SPINNING: SlotView = { ...RESTING, isSpinning: true, shownCents: 99_900 };
const BROKE = { shownCents: 50, canSpin: false, isOutOfFunds: true };
const ADVICE = "Out of chips. Use Reset Funds in Settings.";

it("tests with a spin that wins and one that loses", () => {
    expect([JACKPOT.payoutCents, LOSS.payoutCents]).toEqual([100_000, 0]);
});

describe("slotMessage", () => {
    it.each<[string, Partial<SlotView>, string]>([
        ["before the first spin", {}, "Place your bet and pull"],
        ["while the reels turn", { isSpinning: true }, "Good luck!"],
        ["after a win", { lastSpin: JACKPOT }, "You win $1000!"],
        ["after a loss", { lastSpin: LOSS }, "No win. Spin again"],
        ["with no stake", { lastSpin: LOSS, stakeChips: 0, canSpin: false }, "Place a bet to spin"],
        ["with too few chips for the stake", { lastSpin: LOSS, canSpin: false }, "Lower your stake to spin"],
        ["with no chips to play", { ...BROKE, lastSpin: LOSS }, ADVICE],
        ["after winning only free spins", { lastSpin: MOONS, freeSpins: ROUND }, "You win 8 free spins!"],
        [
            "after winning chips and free spins",
            { lastSpin: { ...JACKPOT, freeSpins: 8 }, freeSpins: ROUND },
            "You win $1000 and 8 free spins!",
        ],
        ["between free spins", { lastSpin: { ...LOSS, isFree: true }, freeSpins: ROUND }, "Free spins left: 8"],
        [
            "after the last free spin",
            { lastSpin: { ...LOSS, isFree: true }, freeSpins: { ...ROUND, left: 0, wonCents: 4_200 } },
            "Your free spins won $42!",
        ],
        [
            "after the first paid spin that follows free ones",
            { lastSpin: LOSS, freeSpins: { ...ROUND, left: 0, wonCents: 4_200 } },
            "No win. Spin again",
        ],
    ])("says what to do %s", (_when, change, text) => {
        expect(slotMessage({ ...RESTING, ...change }, "$").text).toBe(text);
    });

    it("lights up only for a win, in the player's currency", () => {
        expect(slotMessage({ ...RESTING, lastSpin: JACKPOT }, "€")).toEqual({ text: "You win €1000!", tone: "win" });
        expect(slotMessage({ ...RESTING, lastSpin: LOSS }, "€").tone).toBe("neutral");
    });
});

describe("describeSlot", () => {
    it("introduces the machine, and says how to spin", () => {
        expect(describeSlot(RESTING, null, "$")).toBe("Lucky Atom. Stake $1. Funds $1000. Press Space to spin.");
    });

    it("keeps quiet until the reels stop, so that it does not give the spin away", () => {
        expect(describeSlot(SPINNING, RESTING, "$")).toBeNull();
    });

    it.each<[string, Partial<SlotView>, string]>([
        ["a win", { shownCents: 199_900, lastSpin: JACKPOT }, "You win $1000! Funds $1999."],
        ["a loss", { shownCents: 99_900, lastSpin: LOSS }, "No win. Spin again. Funds $999."],
        ["a last chip lost", { ...BROKE, lastSpin: LOSS }, `${ADVICE} Funds $0.50.`],
    ])("tells how a spin went: %s", (_what, change, text) => {
        expect(describeSlot({ ...RESTING, ...change }, SPINNING, "$")).toBe(text);
    });

    it("says a new stake, and whether it can be played", () => {
        const raised = { ...RESTING, stakeChips: 5 };
        expect(describeSlot(raised, RESTING, "$")).toBe("Stake $5.");
        expect(describeSlot({ ...raised, canSpin: false }, RESTING, "$")).toBe("Stake $5. Lower your stake to spin.");
        expect(describeSlot({ ...RESTING, stakeChips: 0, canSpin: false }, RESTING, "$")).toBe("Stake $0.");
        expect(describeSlot({ ...raised, ...BROKE }, RESTING, "$")).toBe(`Stake $5. ${ADVICE}`);
    });

    it("says new funds, and nothing when nothing changed", () => {
        expect(describeSlot(RESTING, { ...RESTING, shownCents: 0 }, "$")).toBe("Funds $1000.");
        expect(describeSlot(RESTING, RESTING, "$")).toBeNull();
    });
});
