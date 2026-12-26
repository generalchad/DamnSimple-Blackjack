import { Constants, OUT_OF_CHIPS_ADVICE } from "../Constants";
import { BetZoneDescriptor, StationActionDescriptor } from "../core/CasinoStationSession";
import { GameState, isHandUnderWay } from "./GameState";
import { TableSession } from "./TableSession";

export type BlackjackCommand =
    | "hit"
    | "stand"
    | "double"
    | "split"
    | "takeInsurance"
    | "declineInsurance"
    | "sameBet"
    | "changeBet"
    | "leave"
    | "chipRunner";

type BlackjackAction = StationActionDescriptor<BlackjackCommand>;

/** The id of Blackjack's one bet zone. */
export const MAIN_BET = "main";

export function blackjackBetZones(session: TableSession): readonly BetZoneDescriptor[] {
    const lastBet = session.getLastBet();
    const openingBet = lastBet >= Constants.MIN_BET ? lastBet : Constants.DEFAULT_BET;
    return [{ id: MAIN_BET, minBet: Constants.MIN_BET, openingBet }];
}

/** What a player who cannot afford a bet can do about it, or null. Online, the betting panel has a button for it. */
export function outOfFundsAdvice(session: TableSession): string | null {
    return session.mode === "solo" && session.isOutOfFunds() ? OUT_OF_CHIPS_ADVICE : null;
}

/** Blackjack's buttons, solo or online. After a solo round Hit and Stand become the replay choices. */
export function blackjackActions(session: TableSession, isAnimating: boolean): readonly BlackjackAction[] {
    const gameState = session.getGameState();
    const isOnline = session.mode === "online";
    const isRoundOver = gameState === GameState.GameOver;
    const isReplay = isRoundOver && !isOnline;
    const canHit = session.canHit();
    // Split Aces that may be split again take no more cards, but the player can still stand.
    const hasTurn = canHit || session.canStand();
    // Online, the offer comes before any hand has its turn.
    const isInsuranceOffered = (hasTurn || isOnline) && session.isInsuranceOfferOpen();

    const canPlay = gameState === GameState.PlayerTurn && !isAnimating && !(isOnline && session.isActionInProgress());

    // Online, a player may always leave, even in the middle of a hand or a stuck request.
    const online = session.getOnlineTableView();
    const canCallRunner = online?.canCallChipRunner === true;
    const canLeave = isOnline
        ? (online?.localSeatIndex ?? null) !== null
        : isRoundOver || gameState === GameState.Betting;

    const hitOrSameBet: Pick<BlackjackAction, "command" | "label" | "isEnabled"> = isReplay
        ? { command: "sameBet", label: "Same Bet", isEnabled: true }
        : { command: "hit", label: "Hit", isEnabled: canPlay && canHit };
    const standOrChangeBet: Pick<BlackjackAction, "command" | "label" | "isEnabled"> = isReplay
        ? { command: "changeBet", label: "Change Bet", isEnabled: true }
        : { command: "stand", label: "Stand", isEnabled: canPlay && session.canStand() };
    const canDouble = canHit && session.canDoubleDown();
    const canSplit = hasTurn && session.canSplit();

    return [
        { id: "hit", key: "W", tone: "primary", isVisible: canHit || isReplay, ...hitOrSameBet },
        { id: "stand", key: "S", tone: "danger", isVisible: hasTurn || isReplay, ...standOrChangeBet },
        {
            id: "double",
            command: "double",
            label: "Double",
            key: "A",
            tone: "caution",
            isVisible: canDouble,
            isEnabled: canDouble && canPlay,
        },
        {
            id: "split",
            command: "split",
            label: "Split",
            key: "E",
            tone: "special",
            isVisible: canSplit,
            isEnabled: canSplit && canPlay,
        },
        {
            id: "insurance",
            command: "takeInsurance",
            label: "Insurance",
            key: "F",
            tone: "neutral",
            isVisible: isInsuranceOffered,
            isEnabled: canPlay && isInsuranceOffered && session.canTakeInsurance(),
        },
        {
            id: "declineInsurance",
            command: "declineInsurance",
            label: "Decline Ins.",
            key: "D",
            tone: "neutral",
            isVisible: isInsuranceOffered,
            isEnabled: canPlay && isInsuranceOffered && session.canDeclineInsurance(),
        },
        {
            id: "chipRunner",
            command: "chipRunner",
            label: "Call Chip Runner",
            key: "C",
            tone: "special",
            isVisible: canCallRunner,
            isEnabled: canCallRunner && !session.isActionInProgress(),
        },
        {
            id: "leave",
            command: "leave",
            label: "Leave",
            key: "Q",
            tone: "quiet",
            isVisible: canLeave,
            isEnabled: canLeave,
        },
    ];
}

/** True when a seated player has nothing at stake, so that going elsewhere costs them no bet. */
export function isBetweenHands(session: TableSession): boolean {
    const online = session.getOnlineTableView();
    if (online !== null) {
        // While the connection is down, a hand may be under way that this page has not heard of.
        const isSeated = online.connectionStatus === "connected" && online.localSeatIndex !== null;
        return isSeated && !online.leaveRequiresWarning;
    }
    return !isHandUnderWay(session.getGameState());
}

/** Runs a button's command on the session. */
export function performBlackjackAction(session: TableSession, command: BlackjackCommand): void {
    const commands: Record<BlackjackCommand, () => unknown> = {
        hit: () => session.hit(),
        stand: () => session.stand(),
        double: () => session.doubleDown(),
        split: () => session.split(),
        takeInsurance: () => session.takeInsurance(),
        declineInsurance: () => session.declineInsurance(),
        sameBet: () => session.sameBet(),
        changeBet: () => session.changeBet(),
        chipRunner: () => session.callChipRunner?.(),
        leave: () => session.leaveTable(),
    };
    commands[command]();
}
