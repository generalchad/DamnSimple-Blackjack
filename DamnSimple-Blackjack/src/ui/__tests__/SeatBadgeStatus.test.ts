import { GameResult } from "../../game/GameState";
import { OnlineSeatBadge } from "../../game/TableSession";
import { describeSeatOutcome, seatStatusLabel } from "../SeatBadgeStatus";

const { PlayerWins, DealerWins, Push, PlayerBlackjack, InProgress } = GameResult;

function badge(overrides: Partial<OnlineSeatBadge> = {}): OnlineSeatBadge {
    return {
        seatIndex: 1,
        seatId: "seat-2",
        label: "Seat 2",
        isLocal: false,
        isActing: false,
        status: "occupied",
        isSittingOut: false,
        hasBetThisRound: true,
        passedThisRound: false,
        betChips: 20,
        score: 18,
        isSoft: false,
        handCount: 1,
        activeHandResult: InProgress,
        handResults: [InProgress],
        isBlackjack: false,
        isBusted: false,
        insuranceDecision: "ineligible",
        insuranceHalfChips: 0,
        ...overrides,
    };
}

describe("describeSeatOutcome", () => {
    it.each<[string, GameResult[], string | null]>([
        ["a win", [PlayerWins], "Win"],
        ["a push", [Push], "Push"],
        ["a loss", [DealerWins], "Lost"],
        ["a paid natural", [PlayerBlackjack], "Blackjack"],
        ["a split that won twice", [PlayerWins, PlayerWins], "Win"],
        ["a split with mixed results", [PlayerWins, DealerWins], "1W · 1L"],
        ["four hands with every result", [DealerWins, PlayerWins, Push, DealerWins], "1W · 1P · 2L"],
        ["no hands", [], null],
        ["an unsettled hand", [PlayerWins, InProgress], null],
    ])("describes %s", (_label, results, expected) => {
        expect(describeSeatOutcome(results)).toBe(expected);
    });
});

describe("seatStatusLabel", () => {
    it("shows the result during Settlement instead of Stood", () => {
        const seat = badge({ activeHandResult: PlayerWins, handResults: [PlayerWins] });
        expect(seatStatusLabel(seat, "DealerTurn", true)).toBe("Stood");
        expect(seatStatusLabel(seat, "Settlement", true)).toBe("Win");
    });

    it("shows Push, not Blackjack, for a natural that tied the dealer's", () => {
        const seat = badge({ isBlackjack: true, activeHandResult: Push, handResults: [Push] });
        expect(seatStatusLabel(seat, "DealerTurn", false)).toBe("Blackjack");
        expect(seatStatusLabel(seat, "Settlement", false)).toBe("Push");
    });

    it("keeps Bust for a seat with every hand over 21", () => {
        const seat = badge({ isBusted: true, handResults: [DealerWins, DealerWins] });
        expect(seatStatusLabel(seat, "Settlement", true)).toBe("Bust");
    });

    it("puts a dropped connection and the acting seat ahead of everything else", () => {
        expect(seatStatusLabel(badge({ status: "disconnected", isActing: true }), "PlayerTurns", false)).toBe(
            "Disconnected",
        );
        expect(seatStatusLabel(badge({ isActing: true, isBusted: true }), "PlayerTurns", false)).toBe("Acting");
    });

    it("shows a seat that passed as Passed through Settlement", () => {
        const seat = badge({ passedThisRound: true, handCount: 0, activeHandResult: null, handResults: [] });
        expect(seatStatusLabel(seat, "Settlement", false)).toBe("Passed");
    });
});
