import { Constants } from "../../Constants";
import {
    BlackjackCommand,
    MAIN_BET,
    blackjackActions,
    blackjackBetZones,
    isBetweenHands,
    outOfFundsAdvice,
    performBlackjackAction,
} from "../BlackjackStation";
import { PlayerHandInfo } from "../BlackjackGame";
import { GameState } from "../GameState";
import { OnlineHudState, TableSession } from "../TableSession";

interface Table {
    mode: "solo" | "online";
    state: GameState;
    can: readonly ("hit" | "stand" | "double" | "split" | "takeInsurance" | "declineInsurance")[];
    isInsuranceOpen: boolean;
    isHandOpen: boolean;
    isActionInProgress: boolean;
    isSeated: boolean;
    isConnected: boolean;
    hasLiveBet: boolean;
    canCallRunner?: boolean;
    isOutOfFunds: boolean;
}

const PLAYING: Table = {
    mode: "solo",
    state: GameState.PlayerTurn,
    can: ["hit", "stand"],
    isInsuranceOpen: false,
    isHandOpen: true,
    isActionInProgress: false,
    isSeated: true,
    isConnected: true,
    hasLiveBet: true,
    isOutOfFunds: false,
};

function sessionFor(overrides: Partial<Table>): TableSession {
    const table = { ...PLAYING, ...overrides };
    const session: Partial<TableSession> = {
        mode: table.mode,
        getGameState: () => table.state,
        getActivePlayerHandInfo: () => ({ canHit: table.isHandOpen }) as PlayerHandInfo,
        canHit: () => table.can.includes("hit"),
        canStand: () => table.can.includes("stand"),
        canDoubleDown: () => table.can.includes("double"),
        canSplit: () => table.can.includes("split"),
        isInsuranceOfferOpen: () => table.isInsuranceOpen,
        canTakeInsurance: () => table.can.includes("takeInsurance"),
        canDeclineInsurance: () => table.can.includes("declineInsurance"),
        isActionInProgress: () => table.isActionInProgress,
        isOutOfFunds: () => table.isOutOfFunds,
        getOnlineTableView: () =>
            table.mode === "online"
                ? ({
                      localSeatIndex: table.isSeated ? 2 : null,
                      connectionStatus: table.isConnected ? "connected" : "reconnecting",
                      leaveRequiresWarning: table.hasLiveBet,
                      canCallChipRunner: table.canCallRunner ?? false,
                  } as OnlineHudState)
                : null,
    };
    return session as TableSession;
}

/** The visible buttons in order, with a disabled one in brackets. */
function buttons(overrides: Partial<Table>, isAnimating = false): string[] {
    return blackjackActions(sessionFor(overrides), isAnimating)
        .filter((action) => action.isVisible)
        .map((action) => (action.isEnabled ? action.label : `(${action.label})`));
}

describe("isBetweenHands", () => {
    it("is true at a solo table before and after a hand, and false during one", () => {
        const { Initial, Betting, Dealing, PlayerTurn, DealerTurn, GameOver } = GameState;
        [Initial, Betting, GameOver].forEach((state) => expect(isBetweenHands(sessionFor({ state }))).toBe(true));
        [Dealing, PlayerTurn, DealerTurn].forEach((state) => expect(isBetweenHands(sessionFor({ state }))).toBe(false));
    });

    it("is true at an online table while the player has no live bet, even if others are playing", () => {
        expect(isBetweenHands(sessionFor({ mode: "online", hasLiveBet: false }))).toBe(true);
        expect(isBetweenHands(sessionFor({ mode: "online" }))).toBe(false);
    });

    it("is false while an online table cannot say whether a bet is live", () => {
        const waiting = { mode: "online", hasLiveBet: false } as const;
        expect(isBetweenHands(sessionFor({ ...waiting, isConnected: false }))).toBe(false);
        expect(isBetweenHands(sessionFor({ ...waiting, isSeated: false }))).toBe(false);
    });
});

describe("outOfFundsAdvice", () => {
    it("points a solo player who cannot afford a bet to Reset Funds", () => {
        expect(outOfFundsAdvice(sessionFor({ isOutOfFunds: true }))).toMatch(/Reset Funds in Settings/);
        expect(outOfFundsAdvice(sessionFor({}))).toBeNull();
    });

    it("says nothing online, where the betting panel offers a chip reset", () => {
        expect(outOfFundsAdvice(sessionFor({ mode: "online", isOutOfFunds: true }))).toBeNull();
    });
});

describe("Blackjack's action buttons", () => {
    it("always lists the same buttons, so none moves when another hides", () => {
        const ids = (table: Partial<Table>): string[] => blackjackActions(sessionFor(table), false).map(({ id }) => id);
        const expected = ["hit", "stand", "double", "split", "insurance", "declineInsurance", "chipRunner", "leave"];

        expect(ids({})).toEqual(expected);
        expect(ids({ state: GameState.Betting, can: [] })).toEqual(expected);
        expect(ids({ mode: "online", state: GameState.GameOver, can: [] })).toEqual(expected);
    });

    it("offers a Chip Runner only when the server allows a grant", () => {
        expect(buttons({ mode: "online", canCallRunner: true })).toContain("Call Chip Runner");
        expect(buttons({ mode: "online" })).not.toContain("Call Chip Runner");
    });

    it("gives every button its own key", () => {
        const keys = blackjackActions(sessionFor({}), false).map(({ key }) => key);
        expect(keys.join("")).toBe("WSAEFDCQ");
    });

    it("never enables a hidden button", () => {
        const all: Table["can"] = ["hit", "stand", "double", "split", "takeInsurance", "declineInsurance"];
        const states = [GameState.Initial, GameState.Betting, GameState.Dealing, GameState.DealerTurn];
        for (const mode of ["solo", "online"] as const) {
            for (const state of [...states, GameState.PlayerTurn, GameState.GameOver]) {
                for (const can of [[], all, all.slice(1)]) {
                    const table = { mode, state, can, isSeated: false };
                    const wrong = blackjackActions(sessionFor(table), false).filter((a) => a.isEnabled && !a.isVisible);
                    expect(wrong).toEqual([]);
                }
            }
        }
    });

    describe("during a hand", () => {
        it("offers what the hand allows", () => {
            expect(buttons({})).toEqual(["Hit", "Stand"]);
            expect(buttons({ can: ["hit", "stand", "double", "split"] })).toEqual(["Hit", "Stand", "Double", "Split"]);
        });

        it("offers Stand and Split to a hand that takes no more cards", () => {
            expect(buttons({ can: ["stand", "split"] })).toEqual(["Stand", "Split"]);
            expect(buttons({ can: ["stand", "split"] }, true)).toEqual(["(Stand)", "(Split)"]);
        });

        it("offers insurance beside the hand", () => {
            const can: Table["can"] = ["hit", "stand", "takeInsurance", "declineInsurance"];
            expect(buttons({ can, isInsuranceOpen: true })).toEqual(["Hit", "Stand", "Insurance", "Decline Ins."]);
        });

        it("still lets a player who cannot afford insurance decline it", () => {
            const can: Table["can"] = ["hit", "stand", "declineInsurance"];
            expect(buttons({ can, isInsuranceOpen: true })).toEqual(["Hit", "Stand", "(Insurance)", "Decline Ins."]);
        });

        it("dims every choice while cards are moving", () => {
            const can: Table["can"] = ["hit", "stand", "double", "split"];
            expect(buttons({ can }, true)).toEqual(["(Hit)", "(Stand)", "(Double)", "(Split)"]);
        });

        it("offers nothing while the dealer plays", () => {
            expect(buttons({ state: GameState.DealerTurn, can: [] })).toEqual([]);
        });
    });

    describe("solo between hands", () => {
        it("turns Hit and Stand into the replay choices", () => {
            const table = { state: GameState.GameOver, can: [] };
            expect(buttons(table)).toEqual(["Same Bet", "Change Bet", "Leave"]);

            const commands = blackjackActions(sessionFor(table), false).map(({ id, command }) => [id, command]);
            expect(commands).toEqual(
                expect.arrayContaining([
                    ["hit", "sameBet"],
                    ["stand", "changeBet"],
                ]),
            );
        });

        it("lets the player replay while the last cards are still moving", () => {
            expect(buttons({ state: GameState.GameOver, can: [] }, true)).toEqual(["Same Bet", "Change Bet", "Leave"]);
        });

        it("offers only Leave while betting, and nothing before sitting down", () => {
            expect(buttons({ state: GameState.Betting, can: [] })).toEqual(["Leave"]);
            expect(buttons({ state: GameState.Betting, can: [] }, true)).toEqual(["Leave"]);
            expect(buttons({ state: GameState.Initial, can: [] })).toEqual([]);
        });
    });

    describe("online", () => {
        it("lets a seated player leave in every phase, even while a request is in flight", () => {
            const table: Partial<Table> = { mode: "online", isActionInProgress: true };
            expect(buttons(table)).toEqual(["(Hit)", "(Stand)", "Leave"]);
            for (const state of [GameState.Initial, GameState.Betting, GameState.Dealing, GameState.DealerTurn]) {
                expect(buttons({ ...table, state, can: [] }, true)).toEqual(["Leave"]);
            }
            expect(buttons({ mode: "online", isSeated: false })).toEqual(["Hit", "Stand"]);
        });

        it("offers insurance before any hand has its turn", () => {
            const can: Table["can"] = ["takeInsurance", "declineInsurance"];
            const table: Partial<Table> = { mode: "online", can, isInsuranceOpen: true };
            expect(buttons(table)).toEqual(["Insurance", "Decline Ins.", "Leave"]);
            expect(buttons({ ...table, mode: "solo" })).toEqual([]);
        });

        it("has no replay choices, because the table deals the next round", () => {
            expect(buttons({ mode: "online", state: GameState.GameOver, can: [] })).toEqual(["Leave"]);
        });
    });
});

describe("Blackjack's commands", () => {
    it.each<[BlackjackCommand, keyof TableSession]>([
        ["hit", "hit"],
        ["stand", "stand"],
        ["double", "doubleDown"],
        ["split", "split"],
        ["takeInsurance", "takeInsurance"],
        ["declineInsurance", "declineInsurance"],
        ["sameBet", "sameBet"],
        ["changeBet", "changeBet"],
        ["chipRunner", "callChipRunner"],
        ["leave", "leaveTable"],
    ])("runs %s as %s and nothing else", (command, method) => {
        const calls: PropertyKey[] = [];
        const session = new Proxy({} as TableSession, { get: (_target, name) => () => calls.push(name) });
        performBlackjackAction(session, command);
        expect(calls).toEqual([method]);
    });
});

describe("Blackjack's bet zone", () => {
    const openingBet = (lastBet: number): number =>
        blackjackBetZones({ getLastBet: () => lastBet } as TableSession)[0].openingBet;

    it("is one zone that opens with the last bet", () => {
        expect(blackjackBetZones({ getLastBet: () => 75 } as TableSession)).toEqual([
            { id: MAIN_BET, minBet: Constants.MIN_BET, openingBet: 75 },
        ]);
    });

    it("opens with the default bet when the last one is under the minimum", () => {
        expect(openingBet(0)).toBe(Constants.DEFAULT_BET);
        expect(openingBet(Constants.MIN_BET - 1)).toBe(Constants.DEFAULT_BET);
        expect(openingBet(Constants.MIN_BET)).toBe(Constants.MIN_BET);
    });
});
