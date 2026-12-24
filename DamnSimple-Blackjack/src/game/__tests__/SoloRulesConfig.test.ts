import { Logger, LogLevel } from "../../utils/Logger";
import { NOOP_ANIMATION_SINK } from "../animation";
import { BlackjackGame } from "../BlackjackGame";
import { Card, Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";
import { GameStorage } from "../GameStorage";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../rules/RulesConfig";
import { SoloTableSession } from "../SoloTableSession";
import { ControllableAnimationSink, MemoryStorage } from "./helpers";

const BET = 20;
const FUNDS = 1000;
const RESPLIT_ACES: RulesConfig = { ...DEFAULT_RULES_CONFIG, ALLOW_RESPLIT_ACES: true };

interface Table {
    game: BlackjackGame;
    session: SoloTableSession;
}

function openTable(rules: RulesConfig | undefined, draws: Rank[]): Table {
    const game = new BlackjackGame(rules);
    const cards = draws.map((rank) => new Card(Suit.Clubs, rank));
    jest.spyOn(game.getHandManager(), "drawCard").mockImplementation(() => cards.shift());
    return { game, session: new SoloTableSession(game) };
}

/** Deals to a new player from a stacked shoe: dealer hole, player, dealer upcard, player, then the draws. */
async function deal(
    rules: RulesConfig | undefined,
    player: [Rank, Rank],
    dealer: [Rank, Rank],
    draws: Rank[] = [],
    funds = FUNDS,
): Promise<Table> {
    localStorage.clear();
    GameStorage.saveFunds(funds);
    const table = openTable(rules, [dealer[0], player[0], dealer[1], player[1], ...draws]);
    expect(await table.game.getGameActions().startNewGameAsync(BET)).toBe(true);
    return table;
}

/** What the finished round won or lost, checked against what the table shows for each hand. */
function net({ game }: Table): number {
    expect(game.getGameState()).toBe(GameState.GameOver);
    const change = game.getPlayerFunds() - FUNDS;
    const shown = game
        .getPlayerHands()
        .reduce((sum, hand, index) => sum + (game.getSettledPayout(index) ?? NaN) - hand.bet, 0);
    expect(shown).toBe(change);
    return change;
}

/** The visible buttons in order, with a disabled one in brackets. */
function buttons({ session }: Table, isAnimating = false): string[] {
    return session
        .getActions(isAnimating)
        .filter((action) => action.isVisible)
        .map((action) => (action.isEnabled ? action.label : `(${action.label})`));
}

interface RuleCase {
    change: Partial<RulesConfig>;
    play: (rules: RulesConfig) => Promise<unknown>;
    byDefault: unknown;
    changed: unknown;
}

/** One round for every rule, so a new rule does not compile until solo play is shown to follow it. */
const RULE_CASES: Record<keyof RulesConfig, RuleCase> = {
    DEALER_STAND_SCORE: {
        change: { DEALER_STAND_SCORE: 18 },
        play: async (rules) => {
            const table = await deal(rules, [Rank.Ten, Rank.Six], [Rank.Ten, Rank.Seven], [Rank.Five]);
            await table.game.playerStand();
            return net(table);
        },
        byDefault: -BET,
        changed: BET,
    },
    DEALER_HITS_SOFT_17: {
        change: { DEALER_HITS_SOFT_17: true },
        play: async (rules) => {
            const table = await deal(rules, [Rank.Ten, Rank.Eight], [Rank.Ace, Rank.Six], [Rank.Four]);
            await table.game.playerStand();
            return net(table);
        },
        byDefault: BET,
        changed: -BET,
    },
    BLACKJACK_PAYOUT_RATIO: {
        change: { BLACKJACK_PAYOUT_RATIO: 2 },
        play: async (rules) => net(await deal(rules, [Rank.Ace, Rank.King], [Rank.Ten, Rank.Seven])),
        byDefault: BET * 1.5,
        changed: BET * 2,
    },
    SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: {
        change: { SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: 1.5 },
        play: async (rules) => {
            const draws = [Rank.King, Rank.Seven];
            const table = await deal(rules, [Rank.Ace, Rank.Ace], [Rank.Ten, Rank.Eight], draws);
            await table.game.playerSplit();
            return net(table);
        },
        byDefault: BET,
        changed: BET * 1.5,
    },
    ALLOW_DOUBLE_AFTER_SPLIT: {
        change: { ALLOW_DOUBLE_AFTER_SPLIT: false },
        play: async (rules) => {
            const draws = [Rank.Three, Rank.Ten, Rank.Ten];
            const table = await deal(rules, [Rank.Eight, Rank.Eight], [Rank.Ten, Rank.Eight], draws);
            await table.game.playerSplit();
            const offered = buttons(table).includes("Double");
            const accepted = table.game.doubleDown();
            await table.game.getGameActions().waitForPendingActions();
            return { offered, accepted, bet: table.game.getPlayerHands()[0].bet };
        },
        byDefault: { offered: true, accepted: true, bet: BET * 2 },
        changed: { offered: false, accepted: false, bet: BET },
    },
    ALLOW_RESPLIT_ACES: {
        change: { ALLOW_RESPLIT_ACES: true },
        play: async (rules) => {
            const draws = [Rank.Ace, Rank.Nine, Rank.Nine, Rank.Nine];
            const table = await deal(rules, [Rank.Ace, Rank.Ace], [Rank.Ten, Rank.Eight], draws);
            await table.game.playerSplit();
            await table.game.playerSplit();
            return { hands: table.game.getPlayerHands().length, net: net(table) };
        },
        // By default the first pair stands on 12 and loses while the second hand wins.
        byDefault: { hands: 2, net: 0 },
        changed: { hands: 3, net: BET * 3 },
    },
    MAX_SPLIT_HANDS: {
        change: { MAX_SPLIT_HANDS: 2 },
        play: async (rules) => {
            const draws = [Rank.Eight, Rank.Ten];
            const table = await deal(rules, [Rank.Eight, Rank.Eight], [Rank.Ten, Rank.Eight], draws);
            await table.game.playerSplit();
            const offered = buttons(table).includes("Split");
            await table.game.playerSplit();
            return { offered, hands: table.game.getPlayerHands().length };
        },
        byDefault: { offered: true, hands: 3 },
        changed: { offered: false, hands: 2 },
    },
    INSURANCE_BET_RATIO: {
        change: { INSURANCE_BET_RATIO: 0.25 },
        play: async (rules) => {
            // Enough left for a quarter of the bet, but not for half of it.
            const funds = BET * 1.25;
            const table = await deal(rules, [Rank.Ten, Rank.Nine], [Rank.Nine, Rank.Ace], [], funds);
            const canTake = table.session.canTakeInsurance();
            table.session.takeInsurance();
            return { canTake, stake: table.session.getInsuranceBetAmount(), left: table.game.getPlayerFunds() };
        },
        byDefault: { canTake: false, stake: 0, left: BET * 0.25 },
        changed: { canTake: true, stake: BET * 0.25, left: 0 },
    },
    INSURANCE_PAYOUT_RATIO: {
        change: { INSURANCE_PAYOUT_RATIO: 3 },
        play: async (rules) => {
            const { game, session } = await deal(rules, [Rank.Ten, Rank.Nine], [Rank.King, Rank.Ace]);
            session.takeInsurance();
            await session.stand();
            return { net: game.getPlayerFunds() - FUNDS, message: session.getInsuranceResultMessage() };
        },
        byDefault: { net: 0, message: "Insurance Paid 2:1 (+20)" },
        changed: { net: BET / 2, message: "Insurance Paid 3:1 (+30)" },
    },
};

describe("Solo rounds under other house rules", () => {
    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const originalLevel = Logger.getLevel();

    beforeEach(() => {
        Logger.setLevel(LogLevel.Error);
        Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage(), configurable: true });
    });

    afterEach(() => {
        jest.restoreAllMocks();
        Logger.setLevel(originalLevel);
        if (storage) {
            Object.defineProperty(globalThis, "localStorage", storage);
        } else {
            Reflect.deleteProperty(globalThis, "localStorage");
        }
    });

    it.each(Object.entries(RULE_CASES))("follows %s", async (_rule, { change, play, byDefault, changed }) => {
        expect(changed).not.toEqual(byDefault);
        expect(await play(DEFAULT_RULES_CONFIG)).toEqual(byDefault);
        expect(await play({ ...DEFAULT_RULES_CONFIG, ...change })).toEqual(changed);
    });

    it("plays by the default rules unless told otherwise", () => {
        expect(new BlackjackGame().getRulesConfig()).toBe(DEFAULT_RULES_CONFIG);
        expect(new BlackjackGame(RESPLIT_ACES).getRulesConfig()).toBe(RESPLIT_ACES);
    });

    it("never saves the rules, and finishes a restored round under the new ones", async () => {
        const hitsSoft17 = { ...DEFAULT_RULES_CONFIG, DEALER_HITS_SOFT_17: true };
        await deal(hitsSoft17, [Rank.Ten, Rank.Eight], [Rank.Ace, Rank.Six]);

        const saved = Array.from({ length: localStorage.length }, (_, index) => {
            const key = localStorage.key(index) ?? "";
            return key + localStorage.getItem(key);
        }).join();
        expect(saved).not.toMatch(/SOFT_17|rules/i);

        const reloaded = openTable(undefined, [Rank.Four]);
        await reloaded.game.getGameActions().resumeRestoredRound();
        await reloaded.game.playerStand();
        expect(net(reloaded)).toBe(BET);
    });

    describe("when split Aces may be split again", () => {
        const splitAces = (draws: Rank[], funds?: number, rules = RESPLIT_ACES): Promise<Table> =>
            deal(rules, [Rank.Ace, Rank.Ace], [Rank.Ten, Rank.Eight], draws, funds);

        it("offers a second pair Stand and Split, and never another card", async () => {
            const table = await splitAces([Rank.Ace, Rank.Nine]);
            await table.game.playerSplit();
            expect(buttons(table)).toEqual(["Stand", "Split"]);
            expect(buttons(table, true)).toEqual(["(Stand)", "(Split)"]);

            await table.game.playerHit();
            expect(table.game.doubleDown()).toBe(false);
            expect(table.game.getPlayerHands().map((hand) => hand.cards.length)).toEqual([2, 1]);

            await table.game.playerStand();
            expect(table.game.getPlayerHands().map((hand) => hand.result)).toEqual([
                GameResult.DealerWins,
                GameResult.PlayerWins,
            ]);
            expect(net(table)).toBe(0);
        });

        it("stands by itself on any other card", async () => {
            const table = await splitAces([Rank.Nine, Rank.Nine]);
            await table.game.playerSplit();
            expect(net(table)).toBe(BET * 2);
        });

        it("stands by itself once the hand limit is reached", async () => {
            const table = await splitAces([Rank.Ace, Rank.Ace, Rank.Ace, Rank.Nine, Rank.Nine, Rank.Nine]);
            for (let split = 0; split < 3; split++) {
                await table.game.playerSplit();
            }
            expect(table.game.getPlayerHands()).toHaveLength(4);
            expect(net(table)).toBe(BET * 2);
        });

        it("stands by itself when the player cannot pay for another hand", async () => {
            const table = await splitAces([Rank.Ace, Rank.Nine], BET * 2);
            await table.game.playerSplit();
            expect(table.game.getGameState()).toBe(GameState.GameOver);
            expect(table.game.getPlayerHands()).toHaveLength(2);
        });

        it("still lets the player stand if their funds shrink while they decide", async () => {
            const table = await splitAces([Rank.Ace, Rank.Nine]);
            await table.game.playerSplit();
            table.game.getPlayerFundsManager().setFunds(0);
            expect(buttons(table)).toEqual(["Stand"]);
            await table.game.playerStand();
            expect(table.game.getGameState()).toBe(GameState.GameOver);
        });

        it("plays on if funds are reset while the card that ended the hand is still moving", async () => {
            const table = await splitAces([Rank.Ace, Rank.Nine], BET * 2);
            const cardDealt = jest.fn(() => {
                table.game.resetFunds();
                return Promise.resolve();
            });
            table.game.setAnimationSink({ ...NOOP_ANIMATION_SINK, cardDealt });
            await table.game.playerSplit();
            expect(cardDealt).toHaveBeenCalled();
            expect(table.game.getGameState()).toBe(GameState.GameOver);
        });

        it("offers the same choice after a reload", async () => {
            await (await splitAces([Rank.Ace])).game.playerSplit();

            const reloaded = openTable(RESPLIT_ACES, [Rank.Nine, Rank.Nine, Rank.Nine]);
            await reloaded.game.getGameActions().resumeRestoredRound();
            expect(buttons(reloaded)).toEqual(["Stand", "Split"]);
            await reloaded.game.playerSplit();
            expect(net(reloaded)).toBe(BET * 3);
        });

        it("stands and plays on if a reload brings back rules that forbid it", async () => {
            await (await splitAces([Rank.Ace])).game.playerSplit();

            const reloaded = openTable(undefined, [Rank.Nine]);
            await reloaded.game.getGameActions().resumeRestoredRound();
            expect(reloaded.game.getPlayerHands()).toHaveLength(2);
            expect(net(reloaded)).toBe(0);
        });
    });

    it.each([
        ["by default", DEFAULT_RULES_CONFIG],
        ["when they may be split again", RESPLIT_ACES],
    ])("shows no buttons while split Aces wait for their cards %s", async (_name, rules) => {
        const table = await deal(rules, [Rank.Ace, Rank.Ace], [Rank.Ten, Rank.Eight], [Rank.Nine, Rank.Nine]);
        const sink = new ControllableAnimationSink();
        table.game.setAnimationSink(sink);

        const split = table.game.playerSplit();
        expect(sink.steps.map((step) => step.type)).toEqual(["renderCards"]);
        expect(buttons(table, true)).toEqual([]);

        while (table.game.getGameState() !== GameState.GameOver) {
            expect(buttons(table, true)).toEqual([]);
            sink.resolveNext();
            await new Promise((resolve) => setImmediate(resolve));
        }
        await split;
    });
});
