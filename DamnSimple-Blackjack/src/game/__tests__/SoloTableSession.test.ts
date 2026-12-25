import { Constants } from "../../Constants";
import { Logger, LogLevel } from "../../utils/Logger";
import { CasinoStationSession } from "../../core/CasinoStationSession";
import { AnimationSink } from "../animation";
import { BlackjackGame } from "../BlackjackGame";
import { BlackjackCommand } from "../BlackjackStation";
import { Card, Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";
import { GameStorage } from "../GameStorage";
import { SoloTableSession } from "../SoloTableSession";
import { TableSession } from "../TableSession";
import { MemoryStorage } from "./helpers";

const BET = 20;
const STARTING_FUNDS = 1000;

const noopAnimationSink: AnimationSink = {
    cardDealt: () => Promise.resolve(),
    renderCards: () => Promise.resolve(),
    flipCard: (card) => card.flip(),
};

function createSession(ranks: Rank[], funds: number = STARTING_FUNDS): { game: BlackjackGame; session: TableSession } {
    GameStorage.saveFunds(funds);
    const game = new BlackjackGame();
    game.setAnimationSink(noopAnimationSink);
    const cards = ranks.map((rank) => new Card(Suit.Clubs, rank));
    jest.spyOn(game.getHandManager(), "drawCard").mockImplementation(() => cards.shift());
    const session: TableSession = new SoloTableSession(game);
    return { game, session };
}

function expectSessionParity(session: TableSession, game: BlackjackGame): void {
    const state = game.getGameState();
    const activeHand = game.getActivePlayerHandInfo();
    expect(session.mode).toBe("solo");
    expect(session.getGameState()).toBe(state);
    expect(session.getGameResult()).toBe(game.getGameResult());
    expect(session.getPlayerFunds()).toBe(game.getPlayerFunds());
    expect(session.isOutOfFunds()).toBe(game.isOutOfFunds());
    expect(session.getRulesConfig()).toBe(game.getRulesConfig());
    expect(session.getCurrentBet()).toBe(game.getCurrentBet());
    expect(session.getLastBet()).toBe(game.getGameActions().getLastBet());
    expect(session.getPlayerHands()).toBe(game.getPlayerHands());
    expect(session.getActivePlayerHandIndex()).toBe(game.getActivePlayerHandIndex());
    expect(session.getActivePlayerHandInfo()).toBe(activeHand);
    expect(session.getDealerHand()).toBe(game.getDealerHand());
    expect(session.getDealerScore()).toBe(game.getDealerScore());
    expect(session.getDealerFullScore()).toBe(game.getDealerFullScore());
    expect(session.canHit()).toBe(
        state === GameState.PlayerTurn && !!activeHand && activeHand.canHit && !activeHand.isResolved,
    );
    expect(session.canStand()).toBe(state === GameState.PlayerTurn && !!activeHand && !activeHand.isResolved);
    expect(session.canDoubleDown()).toBe(game.canDoubleDown());
    expect(session.canSplit()).toBe(game.canSplit());
    expect(session.isInsuranceOfferOpen()).toBe(game.isInsuranceOfferOpen());
    expect(session.canTakeInsurance()).toBe(
        game.isInsuranceOfferOpen() &&
            game.getPlayerFunds() >=
                (activeHand ? activeHand.bet : game.getCurrentBet()) * Constants.INSURANCE_BET_RATIO,
    );
    expect(session.canDeclineInsurance()).toBe(game.isInsuranceOfferOpen());
    expect(session.getInsuranceBetAmount()).toBe(game.getInsuranceBetAmount());
    expect(session.getInsuranceResultMessage()).toBe(game.getInsuranceResultMessage());
    expect(session.isActionInProgress()).toBe(game.getGameActions().isActionCurrentlyInProgress());
    expect(session.isWholeChipBettingOnly()).toBe(false);
    expect(session.getOnlineTableView()).toBeNull();
}

async function waitForPending(game: BlackjackGame): Promise<void> {
    await game.getGameActions().waitForPendingActions();
}

describe("SoloTableSession", () => {
    const originalLevel = Logger.getLevel();

    beforeEach(() => {
        Logger.setLevel(LogLevel.Error);
        Object.defineProperty(globalThis, "localStorage", {
            value: new MemoryStorage(),
            configurable: true,
            writable: true,
        });
    });

    afterEach(() => {
        Logger.setLevel(originalLevel);
        jest.restoreAllMocks();
    });

    it("plays a full solo round with same bet, change bet, and leave through the session", async () => {
        const { game, session } = createSession([
            Rank.Nine,
            Rank.Five,
            Rank.Seven,
            Rank.Six,
            Rank.Seven,
            Rank.Eight,
            Rank.Ten,
            Rank.Nine,
            Rank.Seven,
            Rank.Eight,
        ]);
        expectSessionParity(session, game);
        expect(session.canHit()).toBe(false);
        expect(session.canStand()).toBe(false);

        session.sitDown();
        expect(session.getGameState()).toBe(GameState.Betting);
        session.setCurrentBet(BET);
        expect(session.getCurrentBet()).toBe(BET);
        expectSessionParity(session, game);

        session.passBet();
        expect(session.getGameState()).toBe(GameState.Betting);
        expectSessionParity(session, game);

        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        expect(session.canHit()).toBe(true);
        expect(session.canStand()).toBe(true);
        expect(session.getPlayerHands()).toHaveLength(1);
        expect(session.getPlayerHands()[0].cards).toHaveLength(2);
        expectSessionParity(session, game);

        await session.hit();
        expect(session.getActivePlayerHandInfo()?.cards).toHaveLength(3);
        expect(game.getPlayerScore()).toBe(18);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expectSessionParity(session, game);

        await session.stand();
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(session.getGameResult()).toBe(GameResult.PlayerWins);
        expect(session.getPlayerHands()[0].result).toBe(GameResult.PlayerWins);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS + BET);
        expect(game.getDealerFullScore()).toBe(24);
        expectSessionParity(session, game);

        expect(session.sameBet()).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS);
        expectSessionParity(session, game);

        await session.stand();
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(session.getGameResult()).toBe(GameResult.Push);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS + BET);
        expectSessionParity(session, game);

        session.changeBet();
        expect(session.getGameState()).toBe(GameState.Betting);
        expectSessionParity(session, game);

        await session.requestOnlineChipReset();
        expect(session.getGameState()).toBe(GameState.Betting);
        expectSessionParity(session, game);

        session.leaveTable();
        expect(session.getGameState()).toBe(GameState.Initial);
        expect(session.getPlayerHands()).toEqual([]);
        expect(session.getDealerHand()).toEqual([]);
        expectSessionParity(session, game);
        expect(new SoloTableSession(game).getBlackjackGame()).toBe(game);
    });

    it("plays a round through the station contract alone", async () => {
        const { game, session } = createSession([Rank.Ten, Rank.Ten, Rank.Nine, Rank.Eight]);
        const station: CasinoStationSession<BlackjackCommand> = session;
        const enabled = (): string[] =>
            station
                .getActions(false)
                .filter((action) => action.isEnabled)
                .map((action) => action.command);

        session.sitDown();
        const [zone] = station.getBetZones();
        station.setBets({ [zone.id]: BET });
        expect(session.getCurrentBet()).toBe(BET);
        expect(enabled()).toEqual(["leave"]);

        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(enabled()).toEqual(["hit", "stand", "double"]);

        station.performAction("stand");
        // A command returns at once, so let the dealer finish.
        await new Promise((resolve) => setImmediate(resolve));
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(enabled()).toEqual(["sameBet", "changeBet", "leave"]);
        expect(station.getBetZones()[0].openingBet).toBe(BET);

        station.performAction("changeBet");
        station.performAction("leave");
        expect(session.getGameState()).toBe(GameState.Initial);
        expect(enabled()).toEqual([]);
    });

    it("delegates double down and matches the underlying game", async () => {
        const { game, session } = createSession([Rank.Ten, Rank.Five, Rank.Seven, Rank.Six, Rank.Ten]);
        session.sitDown();
        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        expect(session.canDoubleDown()).toBe(true);
        expectSessionParity(session, game);

        expect(session.doubleDown()).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(session.getPlayerHands()[0].bet).toBe(BET * 2);
        expect(session.getPlayerHands()[0].result).toBe(GameResult.PlayerWins);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS + BET * 2);
        expect(game.getDealerFullScore()).toBe(17);
        expectSessionParity(session, game);
    });

    it("delegates split hands and settles each stake through the session", async () => {
        const { game, session } = createSession([Rank.Ten, Rank.Eight, Rank.Seven, Rank.Eight, Rank.Three, Rank.Nine]);
        session.sitDown();
        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.canSplit()).toBe(true);
        expectSessionParity(session, game);

        await session.split();
        expect(session.getPlayerHands()).toHaveLength(2);
        expect(session.getActivePlayerHandIndex()).toBe(0);
        expect(session.getPlayerHands().map((hand) => hand.cards.length)).toEqual([2, 1]);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET * 2);
        expectSessionParity(session, game);

        await session.stand();
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.getActivePlayerHandIndex()).toBe(1);
        expect(session.getPlayerHands()[1].cards).toHaveLength(2);
        expect(session.canHit()).toBe(true);
        expectSessionParity(session, game);

        await session.stand();
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(session.getPlayerHands().map((hand) => hand.result)).toEqual([GameResult.DealerWins, GameResult.Push]);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        expectSessionParity(session, game);
    });

    it("takes insurance through the session and settles the dealer blackjack", async () => {
        const { game, session } = createSession([Rank.King, Rank.Ten, Rank.Ace, Rank.Seven]);
        session.sitDown();
        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        expect(session.isInsuranceOfferOpen()).toBe(true);
        expect(session.canTakeInsurance()).toBe(true);
        expect(session.canDeclineInsurance()).toBe(true);
        expectSessionParity(session, game);

        session.takeInsurance();
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET - BET * Constants.INSURANCE_BET_RATIO);
        expect(session.getInsuranceBetAmount()).toBe(BET * Constants.INSURANCE_BET_RATIO);
        expect(session.isInsuranceOfferOpen()).toBe(false);
        expect(session.canTakeInsurance()).toBe(false);
        expect(session.canDeclineInsurance()).toBe(false);
        expectSessionParity(session, game);

        await session.stand();
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(session.getPlayerHands()[0].result).toBe(GameResult.DealerWins);
        expect(session.getInsuranceResultMessage()).toBe("Insurance Paid 2:1 (+20)");
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS);
        expectSessionParity(session, game);
    });

    it("declines insurance through the session without deducting funds", async () => {
        const { game, session } = createSession([Rank.Nine, Rank.Ten, Rank.Ace, Rank.Seven]);
        session.sitDown();
        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.isInsuranceOfferOpen()).toBe(true);
        expectSessionParity(session, game);

        session.declineInsurance();
        expect(session.isInsuranceOfferOpen()).toBe(false);
        expect(session.getInsuranceBetAmount()).toBe(0);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        expect(session.canTakeInsurance()).toBe(false);
        expect(session.canDeclineInsurance()).toBe(false);
        expectSessionParity(session, game);

        session.takeInsurance();
        expect(session.getInsuranceBetAmount()).toBe(0);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        expectSessionParity(session, game);

        await session.stand();
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(session.getPlayerHands()[0].result).toBe(GameResult.DealerWins);
        expect(session.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        expectSessionParity(session, game);
    });

    it("reports insufficient funds for insurance and keeps the offer open", async () => {
        const { game, session } = createSession([Rank.Nine, Rank.Ten, Rank.Ace, Rank.Seven], BET + 5);
        session.sitDown();
        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.getPlayerFunds()).toBe(5);
        expect(session.isInsuranceOfferOpen()).toBe(true);
        expect(session.canTakeInsurance()).toBe(false);
        expect(session.canDeclineInsurance()).toBe(true);
        expectSessionParity(session, game);

        session.takeInsurance();
        expect(session.getPlayerFunds()).toBe(5);
        expect(session.getInsuranceBetAmount()).toBe(0);
        expect(session.isInsuranceOfferOpen()).toBe(true);
        expectSessionParity(session, game);
    });

    it("rejects leaving mid-hand and switches to betting when same bet cannot be afforded", async () => {
        const { game, session } = createSession([Rank.Ten, Rank.Ten, Rank.Nine, Rank.Seven], BET);
        session.sitDown();
        expect(session.confirmBet(BET)).toBe(true);
        await waitForPending(game);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expect(session.getPlayerFunds()).toBe(0);
        expect(session.sameBet()).toBe(false);
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expectSessionParity(session, game);

        session.leaveTable();
        expect(session.getGameState()).toBe(GameState.PlayerTurn);
        expectSessionParity(session, game);

        await session.stand();
        expect(session.getGameState()).toBe(GameState.GameOver);
        expect(session.getGameResult()).toBe(GameResult.DealerWins);
        expect(session.getPlayerFunds()).toBe(0);
        expectSessionParity(session, game);

        expect(session.sameBet()).toBe(false);
        expect(session.getGameState()).toBe(GameState.Betting);
        expectSessionParity(session, game);
    });
});

describe("isOutOfFunds", () => {
    it.each([
        [0, true],
        [Constants.MIN_BET - 0.5, true],
        [Constants.MIN_BET, false],
        [STARTING_FUNDS, false],
    ])("with %p chips is %p", (funds, isOut) => {
        const { session } = createSession([], funds);
        expect(session.isOutOfFunds()).toBe(isOut);
    });

    it("ends when the funds are reset", () => {
        const { game, session } = createSession([], 0);
        game.resetFunds();
        expect(session.isOutOfFunds()).toBe(false);
    });
});
