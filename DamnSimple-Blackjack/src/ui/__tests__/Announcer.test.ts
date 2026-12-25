import { GameState } from "../../game/GameState";
import { TableAnnouncement, TableAnnouncer, describeTable } from "../Announcer";

const table = (changes: Partial<TableAnnouncement> = {}): TableAnnouncement => ({
    gameState: GameState.PlayerTurn,
    status: "Your Turn",
    tone: "turn",
    handScores: [17],
    activeHandIndex: 0,
    dealerScore: 10,
    bet: 10,
    funds: 990,
    currencySign: "$",
    outOfFundsAdvice: null,
    insuranceResult: null,
    notice: null,
    ...changes,
});
const betting = (changes: Partial<TableAnnouncement> = {}): TableAnnouncement =>
    table({ gameState: GameState.Betting, status: "", tone: "neutral", handScores: [], dealerScore: 0, ...changes });

describe("describeTable", () => {
    it("welcomes the player with the key that sits them down", () => {
        expect(describeTable(betting({ gameState: GameState.Initial }), null)).toBe(
            "Welcome. Play money only. No real gambling. Press Enter to sit down.",
        );
    });

    it("tells a player who cannot afford a bet what to do, in place of asking for one", () => {
        const broke = betting({ bet: 0, funds: 5, outOfFundsAdvice: "Out of chips. Use Reset Funds in Settings." });
        expect(describeTable(broke, betting())).toBe("Out of chips. Use Reset Funds in Settings. Funds $5.");
        expect(describeTable(betting({ bet: 0 }), broke)).toBe("Place your bet. Bet $0. Funds $990.");
    });

    it("opens betting with the bet and funds, then says only a changed bet", () => {
        expect(describeTable(betting(), null)).toBe("Place your bet. Bet $10. Funds $990.");
        expect(describeTable(betting({ bet: 35 }), betting())).toBe("Bet $35.");
    });

    it("says the whole panel when more than the bet changed", () => {
        expect(describeTable(betting({ bet: 35, funds: 500 }), betting())).toBe("Place your bet. Bet $35. Funds $500.");
        expect(describeTable(betting({ bet: 35 }), table())).toBe("Place your bet. Bet $35. Funds $990.");
    });

    it("keeps an online table's own words once the bet is placed", () => {
        const placed = betting({ status: "Bet placed — waiting for table..." });
        expect(describeTable(placed, null)).toBe("Bet placed — waiting for table... Bet $10. Funds $990.");
        expect(describeTable(betting({ status: "Betting" }), null)).toBe("Place your bet. Bet $10. Funds $990.");
    });

    it("gives the scores on the player's turn, and which hand it is after a split", () => {
        expect(describeTable(table(), null)).toBe("Your Turn. You have 17. Dealer shows 10.");
        expect(describeTable(table({ handScores: [8, 19], activeHandIndex: 1 }), null)).toBe(
            "Your Turn. Hand 2 of 2. You have 19. Dealer shows 10.",
        );
    });

    it("says only whose turn it is while another seat acts", () => {
        expect(describeTable(table({ status: "Waiting for Seat 3...", tone: "neutral" }), null)).toBe(
            "Waiting for Seat 3...",
        );
    });

    it("gives the outcome with every score and the new funds", () => {
        const over = table({
            gameState: GameState.GameOver,
            status: "You Win!",
            tone: "win",
            handScores: [20, 15],
            dealerScore: 18,
            insuranceResult: "Insurance lost",
            funds: 1010,
        });
        expect(describeTable(over, null)).toBe(
            "You Win! You have 20 and 15. Dealer has 18. Insurance lost. Funds $1010.",
        );
    });

    it("stays quiet while cards are dealt", () => {
        expect(describeTable(table({ gameState: GameState.Dealing, status: "Dealing Cards..." }), null)).toBeNull();
    });

    it("puts a lost connection before everything else", () => {
        expect(describeTable(table({ notice: "Reconnecting..." }), null)).toBe("Reconnecting...");
    });
});

describe("TableAnnouncer", () => {
    it("speaks once for each change, however often the table refreshes", () => {
        const said: string[] = [];
        const announcer = new TableAnnouncer((text) => said.push(text));

        const refresh = (...views: TableAnnouncement[]) =>
            views.forEach((view) => {
                announcer.update(view);
                announcer.update({ ...view });
            });
        refresh(betting(), betting({ bet: 15 }), betting({ bet: 20 }), table({ handScores: [12] }), table());

        expect(said).toEqual([
            "Place your bet. Bet $10. Funds $990.",
            "Bet $15.",
            "Bet $20.",
            "Your Turn. You have 12. Dealer shows 10.",
            "Your Turn. You have 17. Dealer shows 10.",
        ]);
    });
});
