import { Constants } from "../../Constants";
import { Logger, LogLevel } from "../../utils/Logger";
import { NOOP_ANIMATION_SINK } from "../animation";
import { BlackjackGame } from "../BlackjackGame";
import { BlackjackCommand } from "../BlackjackStation";
import { GameState } from "../GameState";
import { HandEvaluator } from "../rules/HandEvaluator";
import { Payouts } from "../rules/Payouts";
import { SoloTableSession } from "../SoloTableSession";
import { MemoryStorage } from "./helpers";

const SEED = 21;
const ROUNDS = 2500;
const BET = 15;
const MAX_DECISIONS = 100;

function seededRandom(seed: number): () => number {
    let state = seed;
    return () => {
        state = (1664525 * state + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}

// performAction returns immediately, but the next decision needs the completed hand update.
async function play(session: SoloTableSession, command: BlackjackCommand): Promise<void> {
    switch (command) {
        case "hit":
            return session.hit();
        case "stand":
            return session.stand();
        case "split":
            return session.split();
        case "double":
            expect(session.doubleDown()).toBe(true);
            return session.getBlackjackGame().getGameActions().waitForPendingActions();
        case "takeInsurance":
            return session.takeInsurance();
        case "declineInsurance":
            return session.declineInsurance();
        default:
            throw new Error(`Unexpected command during a hand: ${command}`);
    }
}

async function playRound(session: SoloTableSession, decisions: BlackjackCommand[]): Promise<void> {
    const game = session.getBlackjackGame();
    if (game.getPlayerFunds() < Constants.MIN_BET) {
        game.resetFunds();
    }
    const openingFunds = game.getPlayerFunds();
    expect(await game.getGameActions().startNewGameAsync(BET)).toBe(true);
    let insurance = 0;
    while (game.getGameState() === GameState.PlayerTurn) {
        expect(game.getPlayerFunds()).toBeGreaterThanOrEqual(0);
        const legal = session.getActions(false).filter((action) => action.isVisible && action.isEnabled);
        if (!legal.length || decisions.length >= MAX_DECISIONS) {
            throw new Error("Player turn stalled");
        }
        const { command } = legal[Math.floor(Math.random() * legal.length)];
        decisions.push(command);
        await play(session, command);
        if (command === "takeInsurance") {
            // Settlement clears the stake, even on hands that bust before the dealer plays.
            insurance = session.getInsuranceBetAmount();
            expect(insurance).toBeGreaterThan(0);
        }
    }

    expect(game.getGameState()).toBe(GameState.GameOver);
    expect(game.getPlayerFunds()).toBeGreaterThanOrEqual(0);
    const dealerBlackjack = HandEvaluator.isBlackjack(game.getDealerHand());
    let net = Payouts.calculateInsurancePayout(insurance, dealerBlackjack) - insurance;
    for (const [index, hand] of game.getPlayerHands().entries()) {
        if (hand.isSplitAces) {
            expect(hand.cards).toHaveLength(2);
        }
        const payout = game.getSettledPayout(index);
        if (payout === null) {
            throw new Error(`Hand ${index} never settled`);
        }
        net += payout - hand.bet;
    }
    expect(game.getPlayerFunds() - openingFunds).toBe(net);
}

describe("seeded solo rounds", () => {
    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const logLevel = Logger.getLevel();

    afterEach(() => {
        jest.restoreAllMocks();
        Logger.setLevel(logLevel);
        if (storage) {
            Object.defineProperty(globalThis, "localStorage", storage);
        } else {
            Reflect.deleteProperty(globalThis, "localStorage");
        }
    });

    it("settles every round and accounts for every stake and payout", async () => {
        Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage(), configurable: true });
        Logger.setLevel(LogLevel.Error);
        jest.spyOn(Math, "random").mockImplementation(seededRandom(SEED));
        const game = new BlackjackGame();
        game.setAnimationSink(NOOP_ANIMATION_SINK);
        const session = new SoloTableSession(game);
        const played = new Set<BlackjackCommand>();
        let splitAces = false;

        for (let round = 1; round <= ROUNDS; round++) {
            const decisions: BlackjackCommand[] = [];
            try {
                await playRound(session, decisions);
            } catch (error) {
                throw new Error(`Seed ${SEED}, round ${round}, actions [${decisions.join(", ")}]: ${error}`);
            }
            decisions.forEach((command) => played.add(command));
            splitAces ||= game.getPlayerHands().some((hand) => hand.isSplitAces);
        }
        expect([...played]).toEqual(
            expect.arrayContaining(["hit", "stand", "double", "split", "takeInsurance", "declineInsurance"]),
        );
        expect(splitAces).toBe(true);
    }, 10000);
});
