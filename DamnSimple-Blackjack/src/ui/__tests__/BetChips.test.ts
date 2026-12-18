import { Constants } from "../../Constants";
import {
    BET_CHIPS,
    ChipStack,
    MAX_CHIPS_PER_STACK,
    TABLE_CHIPS,
    addChip,
    addWholeChip,
    canAddChip,
    canConfirmBet,
    chipStacks,
    removeChip,
} from "../BetChips";

/** A stack as "value x count", so a failing test reads like the chips on the felt. */
function describeStacks(stacks: ChipStack[]): string[] {
    return stacks.map((stack) => `${stack.denomination.value}x${stack.count}`);
}

function total(stacks: ChipStack[]): number {
    return stacks.reduce((sum, stack) => sum + stack.denomination.value * stack.count, 0);
}

describe("BetChips", () => {
    it("offers 5, 25, 100, and 500, smallest first", () => {
        expect(BET_CHIPS.map((chip) => chip.value)).toEqual([5, 25, 100, 500]);
    });

    it("reaches the minimum bet with the smallest chips", () => {
        expect(Constants.MIN_BET % BET_CHIPS[0].value).toBe(0);
    });

    describe("addChip", () => {
        it("adds the chip's value", () => {
            expect(addChip(10, 25, 1000)).toBe(35);
        });

        it("stops at the player's funds, so the last chip goes all in", () => {
            expect(addChip(900, 500, 1000)).toBe(1000);
            expect(addChip(30, 25, 37.5)).toBe(37.5);
        });
    });

    describe("addWholeChip", () => {
        it("adds the chip's value", () => {
            expect(addWholeChip(10, 25, 1000)).toBe(35);
        });

        it("caps a fractional all-in at the whole-chip part of the funds", () => {
            expect(addWholeChip(10, 5, 12.5)).toBe(12);
            expect(addWholeChip(0, 5, 3.5)).toBe(3);
            expect(addWholeChip(30, 25, 37.5)).toBe(37);
        });

        it("keeps leaving the balance's half-chip remainder untouched", () => {
            expect(addWholeChip(12, 5, 12.5)).toBe(12);
            expect(addWholeChip(900, 500, 1000)).toBe(1000);
        });
    });

    describe("removeChip", () => {
        it("takes off the chip's value", () => {
            expect(removeChip(130, 100)).toBe(30);
        });

        it("stops at an empty bet", () => {
            expect(removeChip(20, 25)).toBe(0);
            expect(removeChip(0, 5)).toBe(0);
        });
    });

    it("allows another chip only while the bet is below the funds", () => {
        expect(canAddChip(995, 1000)).toBe(true);
        expect(canAddChip(1000, 1000)).toBe(false);
    });

    it("confirms a bet from the minimum up to the funds", () => {
        expect(canConfirmBet(0, 1000)).toBe(false);
        expect(canConfirmBet(Constants.MIN_BET - 5, 1000)).toBe(false);
        expect(canConfirmBet(Constants.MIN_BET, 1000)).toBe(true);
        expect(canConfirmBet(1000, 1000)).toBe(true);
        expect(canConfirmBet(Constants.MIN_BET, Constants.MIN_BET - 5)).toBe(false);
    });

    describe("chipStacks", () => {
        it("pays an amount with the fewest chips, largest value first", () => {
            expect(describeStacks(chipStacks(135))).toEqual(["100x1", "25x1", "5x2"]);
            expect(describeStacks(chipStacks(1000))).toEqual(["500x2"]);
        });

        it("shows an all-in bet and a 3:2 payout to the half dollar", () => {
            expect(describeStacks(chipStacks(37.5))).toEqual(["25x1", "5x2", "1x2", "0.5x1"]);
            expect(total(chipStacks(37.5))).toBe(37.5);
        });

        it("starts a new stack when one value outgrows a stack", () => {
            const stacks = chipStacks(500 * (MAX_CHIPS_PER_STACK + 2));
            expect(describeStacks(stacks)).toEqual([`500x${MAX_CHIPS_PER_STACK}`, "500x2"]);
        });

        it("adds up to the amount for every whole and half dollar up to a thousand", () => {
            for (let cents = 0; cents <= 100000; cents += 50) {
                expect(total(chipStacks(cents / 100))).toBeCloseTo(cents / 100, 6);
            }
        });

        it("draws nothing for nothing, and leaves out what no chip can show", () => {
            expect(chipStacks(0)).toEqual([]);
            expect(chipStacks(-20)).toEqual([]);
            expect(describeStacks(chipStacks(5.25))).toEqual(["5x1"]);
        });

        it("breaks an amount into any chip set it is given", () => {
            expect(describeStacks(chipStacks(35, BET_CHIPS))).toEqual(["25x1", "5x2"]);
        });

        it("keeps the panel's chips on the table, smallest first", () => {
            expect(TABLE_CHIPS.slice(-BET_CHIPS.length)).toEqual(BET_CHIPS);
            const values = TABLE_CHIPS.map((chip) => chip.value);
            expect(values).toEqual([...values].sort((a, b) => a - b));
        });
    });
});
