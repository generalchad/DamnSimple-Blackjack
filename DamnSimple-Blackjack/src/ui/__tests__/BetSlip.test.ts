import { BetZoneDescriptor } from "../../core/CasinoStationSession";
import {
    addChip,
    bettingFunds,
    canAddChip,
    canConfirmBets,
    fitToFunds,
    openingBets,
    removeChip,
    totalBet,
} from "../BetSlip";

const MIN_BET = 10;
const MAIN: readonly BetZoneDescriptor[] = [{ id: "main", minBet: MIN_BET, openingBet: 25 }];
const PLAYER_AND_TIE: readonly BetZoneDescriptor[] = [
    { id: "player", minBet: MIN_BET, openingBet: 0 },
    { id: "tie", minBet: 5, openingBet: 0 },
];

describe("BetSlip", () => {
    it("starts each zone with its opening bet", () => {
        expect(openingBets(MAIN)).toEqual({ main: 25 });
        expect(openingBets(PLAYER_AND_TIE)).toEqual({ player: 0, tie: 0 });
    });

    it("keeps the balance's cents out of whole-chip bets", () => {
        expect(bettingFunds(37.5, true)).toBe(37);
        expect(bettingFunds(37.5, false)).toBe(37.5);
    });

    describe("addChip", () => {
        it("adds the chip's value", () => {
            expect(addChip({ main: 10 }, "main", 25, 1000)).toEqual({ main: 35 });
        });

        it("stops at the player's funds, so the last chip goes all in", () => {
            expect(addChip({ main: 900 }, "main", 500, 1000)).toEqual({ main: 1000 });
            expect(addChip({ main: 30 }, "main", 25, 37.5)).toEqual({ main: 37.5 });
        });

        it("leaves the other zones alone, and counts them against the funds", () => {
            expect(addChip({ player: 80, tie: 0 }, "tie", 5, 100)).toEqual({ player: 80, tie: 5 });
            expect(addChip({ player: 80, tie: 0 }, "tie", 25, 100)).toEqual({ player: 80, tie: 20 });
            expect(addChip({ player: 100, tie: 0 }, "tie", 25, 100)).toEqual({ player: 100, tie: 0 });
        });

        it("starts a zone that holds nothing yet", () => {
            expect(addChip({}, "tie", 5, 100)).toEqual({ tie: 5 });
        });
    });

    it("takes a chip off one zone, stopping at an empty bet", () => {
        expect(removeChip({ main: 130 }, "main", 100)).toEqual({ main: 30 });
        expect(removeChip({ main: 20 }, "main", 25)).toEqual({ main: 0 });
        expect(removeChip({ player: 20, tie: 10 }, "tie", 5)).toEqual({ player: 20, tie: 5 });
    });

    it("cuts the bets down to the funds, keeping the earlier zones first", () => {
        expect(fitToFunds({ main: 25 }, 1000)).toEqual({ main: 25 });
        expect(fitToFunds({ main: 25 }, 12)).toEqual({ main: 12 });
        expect(fitToFunds({ player: 50, tie: 25 }, 60)).toEqual({ player: 50, tie: 10 });
        expect(fitToFunds({ player: 50, tie: 25 }, 40)).toEqual({ player: 40, tie: 0 });
    });

    it("allows another chip only while the bets are below the funds", () => {
        expect(canAddChip({ main: 995 }, 1000)).toBe(true);
        expect(canAddChip({ main: 1000 }, 1000)).toBe(false);
        expect(canAddChip({ player: 60, tie: 40 }, 100)).toBe(false);
    });

    it("confirms one bet from the minimum up to the funds", () => {
        expect(canConfirmBets(MAIN, { main: 0 }, 1000)).toBe(false);
        expect(canConfirmBets(MAIN, { main: MIN_BET - 5 }, 1000)).toBe(false);
        expect(canConfirmBets(MAIN, { main: MIN_BET }, 1000)).toBe(true);
        expect(canConfirmBets(MAIN, { main: 1000 }, 1000)).toBe(true);
        expect(canConfirmBets(MAIN, { main: MIN_BET }, MIN_BET - 5)).toBe(false);
    });

    it("confirms several bets when each meets its own minimum and the funds cover them all", () => {
        expect(canConfirmBets(PLAYER_AND_TIE, {}, 100)).toBe(false);
        expect(canConfirmBets(PLAYER_AND_TIE, { tie: 5 }, 100)).toBe(true);
        expect(canConfirmBets(PLAYER_AND_TIE, { player: 5, tie: 5 }, 100)).toBe(false);
        expect(canConfirmBets(PLAYER_AND_TIE, { player: 95, tie: 5 }, 100)).toBe(true);
        expect(canConfirmBets(PLAYER_AND_TIE, { player: 100, tie: 5 }, 100)).toBe(false);
    });

    it("can go all in over two zones with cents in the balance", () => {
        for (let cents = 2000; cents < 3000; cents++) {
            const funds = cents / 100;
            const bets = addChip({ player: 10.1, tie: 0 }, "tie", 500, funds);
            expect(canAddChip(bets, funds)).toBe(false);
            expect(canConfirmBets(PLAYER_AND_TIE, bets, funds)).toBe(true);
        }
        expect(totalBet({ player: 10, tie: 5 })).toBe(15);
    });
});
