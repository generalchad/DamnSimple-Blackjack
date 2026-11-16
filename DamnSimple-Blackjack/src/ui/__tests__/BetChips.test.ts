import { Constants } from "../../Constants";
import { BET_CHIPS, addChip, canAddChip, canConfirmBet, removeChip } from "../BetChips";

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
});
