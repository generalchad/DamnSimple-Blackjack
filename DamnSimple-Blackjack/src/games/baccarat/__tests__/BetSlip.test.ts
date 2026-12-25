import { addChip, canBet, removeChip } from "../BetSlip";

describe("addChip", () => {
    it("adds to a spot and leaves the others alone", () => {
        expect(addChip({ tie: 5 }, "player", 25, 100)).toEqual({ tie: 5, player: 25 });
        expect(addChip({ tie: 5, player: 25 }, "player", 25, 100)).toEqual({ tie: 5, player: 50 });
    });

    it("bets what is left when the chip is worth more", () => {
        expect(addChip({ tie: 5 }, "banker", 500, 48)).toEqual({ tie: 5, banker: 43 });
        expect(addChip({ banker: 45 }, "banker", 5, 48)).toEqual({ banker: 48 });
    });

    it.each([
        ["nothing is left", { player: 50 }, 50],
        ["less than the smallest bet is left", { player: 50 }, 54],
        ["the bets already come to more than the funds", { player: 50 }, 20],
    ])("refuses when %s", (_when, bets, funds) => {
        expect(addChip(bets, "tie", 5, funds)).toBeNull();
    });
});

describe("removeChip", () => {
    it("takes the chip off, and a rest that is too small with it", () => {
        expect(removeChip({ player: 50, tie: 5 }, "player", 25)).toEqual({ player: 25, tie: 5 });
        expect(removeChip({ player: 48 }, "player", 45)).toEqual({});
        expect(removeChip({ player: 5 }, "player", 500)).toEqual({});
        expect(removeChip({ player: 5 }, "tie", 5)).toEqual({ player: 5 });
    });
});

it("deals only bets that the player can pay for", () => {
    expect(canBet({}, 100)).toBe(false);
    expect(canBet({ player: 60, tie: 40 }, 100)).toBe(true);
    expect(canBet({ player: 60, tie: 45 }, 100)).toBe(false);
});
