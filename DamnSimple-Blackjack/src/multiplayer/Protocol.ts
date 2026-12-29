// src/multiplayer/Protocol.ts
import { Rank, Suit } from "../game/Card";
import { GameResult } from "../game/GameState";
import { RulesConfig } from "../game/rules/RulesConfig";
import {
    FloorClientMessage,
    FloorServerMessage,
    isFloorClientType,
    isRoomNumber,
    readFloorMessage,
} from "./FloorProtocol";
import {
    MatchClientMessage,
    MatchEvent,
    MatchPoseMessage,
    MatchPrivateState,
    MatchSnapshot,
    Pose,
    readMatchDeed,
    readPose,
} from "./MatchProtocol";
import {
    readChipBets,
    readToss,
    SharedBetClientMessage,
    SharedBetEvent,
    SharedBetPrivateState,
    SharedBetSnapshot,
} from "./SharedBetProtocol";

/** Wire protocol version negotiated in the client `hello` message. */
export const PROTOCOL_VERSION = 2;

/** The socket closes with this code when another tab or a recovery code took over the guest's session. */
export const CLOSE_SESSION_REPLACED = 4000;

/** Maximum WebSocket message size accepted by the service and the client parser. */
export const MAX_WS_PAYLOAD_BYTES = 4096;

/**
 * Card representation safe to broadcast. Hidden cards carry only an opaque
 * server-assigned id, never the suit or rank, until they are revealed.
 */
export type PublicCardDto = { kind: "hidden"; id: string } | { kind: "faceUp"; id: string; suit: Suit; rank: Rank };

export type TablePhase =
    "Empty" | "Idle" | "Betting" | "Dealing" | "Insurance" | "PlayerTurns" | "DealerTurn" | "Settlement";

export type SeatStatus = "empty" | "occupied" | "reserved" | "disconnected" | "leaving";

export type InsuranceDecision = "pending" | "taken" | "declined" | "ineligible";

export interface PublicHandView {
    handId: string;
    cards: PublicCardDto[];
    betChips: number;
    score: number;
    isSoft: boolean;
    result: GameResult;
    isResolved: boolean;
    isBlackjack: boolean;
    isSplitAces: boolean;
    isSplitHand: boolean;
    payoutCents: number | null;
}

export interface PublicSeatView {
    seatIndex: number;
    seatId: string;
    label: string;
    status: SeatStatus;
    isSittingOut: boolean;
    hasBetThisRound: boolean;
    passedThisRound: boolean;
    betChips: number;
    insuranceCents: number;
    insuranceDecision: InsuranceDecision;
    insurancePayoutCents: number | null;
    hands: PublicHandView[];
    activeHandId: string | null;
}

export interface PublicDealerView {
    cards: PublicCardDto[];
    visibleScore: number;
    visibleIsSoft: boolean;
    holeCardRevealed: boolean;
}

export interface PublicTableSnapshot {
    protocolVersion: number;
    tableId: string;
    maxSeats: number;
    seq: number;
    phase: TablePhase;
    roundId: string;
    roundNumber: number;
    shoeCardsRemaining: number;
    rules: RulesConfig;
    dealer: PublicDealerView;
    seats: PublicSeatView[];
    actingSeatIndex: number | null;
    actingHandId: string | null;
    phaseDeadlineMs: number | null;
    serverNowMs: number;
}

export interface LegalActions {
    canBet: boolean;
    canPass: boolean;
    canSameBet: boolean;
    canHit: boolean;
    canStand: boolean;
    canDouble: boolean;
    canSplit: boolean;
    canTakeInsurance: boolean;
    canDeclineInsurance: boolean;
    canLeave: boolean;
    leaveRequiresWarning: boolean;
    canResetChips: boolean;
}

/** What a player is told about their own seat and chips, whatever the game. */
export interface PrivateSeatState {
    guestId: string;
    tableId: string;
    seatIndex: number;
    seatId: string;
    balanceCents: number;
    resetCooldownEndsAtMs: number | null;
    /** A server deadline is proof that the reservation was committed. */
    cashierUntilMs?: number | null;
    /** Omitted by older servers. Null when the player has enough chips. */
    runnerAvailableAtMs?: number | null;
    hasRecoveryCode: boolean;
}

export interface PrivatePlayerState extends PrivateSeatState {
    lastBetChips: number;
    betDecisionId: string | null;
    legalActions: LegalActions;
}

export type TableEventBase = {
    seq: number;
    tableId: string;
    serverNowMs: number;
};

export type TableEvent =
    | (TableEventBase & { type: "seat_updated"; seat: PublicSeatView })
    | (TableEventBase & {
          type: "phase_changed";
          phase: TablePhase;
          roundId: string;
          roundNumber: number;
          phaseDeadlineMs: number | null;
          actingSeatIndex: number | null;
          actingHandId: string | null;
      })
    | (TableEventBase & { type: "bet_placed"; seatIndex: number; seatId: string; betChips: number })
    | (TableEventBase & { type: "seat_passed"; seatIndex: number; seatId: string })
    | (TableEventBase & { type: "card_dealt"; seatIndex: number | null; handId: string | null; card: PublicCardDto })
    | (TableEventBase & { type: "dealer_hole_revealed"; card: PublicCardDto })
    | (TableEventBase & {
          type: "insurance_decided";
          seatIndex: number;
          seatId: string;
          decision: "taken" | "declined";
          insuranceCents: number;
      })
    | (TableEventBase & {
          type: "hand_split";
          seatIndex: number;
          seatId: string;
          sourceHandId: string;
          newHandId: string;
          movedCard: PublicCardDto;
      })
    | (TableEventBase & { type: "hand_updated"; seatIndex: number; seatId: string; hand: PublicHandView })
    | (TableEventBase & {
          type: "round_settled";
          roundId: string;
          roundNumber: number;
          dealer: PublicDealerView;
          seats: PublicSeatView[];
      })
    | (TableEventBase & { type: "shoe_reshuffled"; shoeCardsRemaining: number });

/**
 * Asks for the shared casino floor instead of a seat. `room` is the one the player was in before their connection
 * dropped. A page from before the floor leaves this out, and is seated at once.
 */
export interface FloorHello {
    readonly room: number | null;
}

/** What a seated player, or one about to be, can send. */
export type TableClientMessage =
    | { type: "hello"; protocolVersion: number; floor?: FloorHello }
    | { type: "ping" }
    | { type: "request_snapshot" }
    | {
          type: "place_bet";
          requestId: string;
          roundId: string;
          seatId: string;
          decisionId: string;
          betChips: number;
      }
    | { type: "pass_bet"; requestId: string; roundId: string; seatId: string; decisionId: string }
    | { type: "take_insurance"; requestId: string; roundId: string; seatId: string; handId: string }
    | { type: "decline_insurance"; requestId: string; roundId: string; seatId: string; handId: string }
    | { type: "hit"; requestId: string; roundId: string; seatId: string; handId: string }
    | { type: "stand"; requestId: string; roundId: string; seatId: string; handId: string }
    | { type: "double_down"; requestId: string; roundId: string; seatId: string; handId: string }
    | { type: "split"; requestId: string; roundId: string; seatId: string; handId: string }
    | { type: "visit_cashier"; requestId: string; seatId: string }
    | { type: "leave_table"; requestId: string; roundId: string; seatId: string }
    | SharedBetClientMessage
    | MatchClientMessage
    | MatchPoseMessage;

export type ClientMessage = TableClientMessage | FloorClientMessage;

export type SeatActionErrorCode =
    | "INVALID_MESSAGE"
    | "WRONG_PHASE"
    | "NOT_SEAT_OWNER"
    | "STALE_ROUND"
    | "STALE_DECISION"
    | "NOT_YOUR_TURN"
    | "UNKNOWN_HAND"
    | "ILLEGAL_ACTION"
    | "INSUFFICIENT_FUNDS"
    | "BET_BELOW_MINIMUM"
    | "INSURANCE_NOT_ELIGIBLE"
    | "TABLE_BUSY"
    | "NOT_SEATED"
    | "RATE_LIMITED";

/** What the server shows of one kind of game. */
export interface TableViews {
    readonly snapshot: unknown;
    readonly event: unknown;
    readonly privateState: unknown;
}

export interface BlackjackViews extends TableViews {
    readonly snapshot: PublicTableSnapshot;
    readonly event: TableEvent;
    readonly privateState: PrivatePlayerState;
}

export interface SharedBetViews extends TableViews {
    readonly snapshot: SharedBetSnapshot;
    readonly event: SharedBetEvent;
    readonly privateState: SharedBetPrivateState;
}

export interface MatchViews extends TableViews {
    readonly snapshot: MatchSnapshot;
    readonly event: MatchEvent;
    readonly privateState: MatchPrivateState;
}

/** What the views of every game have in common, which is all that the connection to a table needs of them. */
export interface CommonViews extends TableViews {
    readonly snapshot: { readonly seq: number; readonly serverNowMs: number };
    readonly event: TableEventBase;
    readonly privateState: PrivateSeatState;
}

/** The views of any game that the service runs. */
export type AnyViews = BlackjackViews | SharedBetViews | MatchViews;

export type TableServerMessage<Views extends TableViews = BlackjackViews> =
    | { type: "welcome"; protocolVersion: number; guestId: string; tableId: string; serverNowMs: number }
    | { type: "pong"; serverNowMs: number }
    | { type: "snapshot"; snapshot: Views["snapshot"] }
    | { type: "event"; event: Views["event"] }
    | { type: "private_state"; state: Views["privateState"] }
    /** What somebody else at the table is doing with their hands and feet. */
    | { type: "match_pose"; seatId: string; pose: Pose }
    | { type: "action_ack"; requestId: string; seq: number; serverNowMs: number }
    | {
          type: "action_error";
          requestId: string | null;
          code: SeatActionErrorCode;
          message: string;
          serverNowMs: number;
      }
    | { type: "session_replaced"; serverNowMs: number }
    | { type: "version_mismatch"; serverProtocolVersion: number; clientProtocolVersion: number; serverNowMs: number }
    | { type: "table_busy"; message: string; serverNowMs: number };

export type ServerMessage<Views extends TableViews = BlackjackViews> = TableServerMessage<Views> | FloorServerMessage;

export type ClientMessageParseErrorCode = "INVALID_JSON" | "PAYLOAD_TOO_LARGE" | "UNKNOWN_TYPE" | "INVALID_FIELD";

export type ParseClientMessageResult =
    { ok: true; message: ClientMessage } | { ok: false; code: ClientMessageParseErrorCode; reason: string };

type ParseFailure = Extract<ParseClientMessageResult, { ok: false }>;
type FieldResult<T> = { ok: true; value: T } | ParseFailure;

const UTF8_ENCODER = new TextEncoder();

function fail(code: ClientMessageParseErrorCode, reason: string): ParseFailure {
    return { ok: false, code, reason };
}

function ok(message: ClientMessage): ParseClientMessageResult {
    return { ok: true, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readIdFields<K extends string>(
    record: Record<string, unknown>,
    names: readonly K[],
): FieldResult<Record<K, string>> {
    const values = {} as Record<K, string>;
    for (const name of names) {
        const value = record[name];
        if (!isNonEmptyString(value)) {
            return fail("INVALID_FIELD", `${name} must be a non-empty string`);
        }
        values[name] = value;
    }
    return { ok: true, value: values };
}

function readHello({ protocolVersion, floor }: Record<string, unknown>): ParseClientMessageResult {
    if (!isNonNegativeInteger(protocolVersion)) {
        return fail("INVALID_FIELD", "protocolVersion must be a non-negative integer");
    }
    if (floor === undefined) {
        return ok({ type: "hello", protocolVersion });
    }
    const room = isRecord(floor) ? floor.room : undefined;
    if (room !== null && !isRoomNumber(room)) {
        return fail("INVALID_FIELD", "floor.room must be a room number or null");
    }
    return ok({ type: "hello", protocolVersion, floor: { room } });
}

function validateClientMessageObject(record: Record<string, unknown>): ParseClientMessageResult {
    const type = record.type;
    if (typeof type !== "string") {
        return fail("INVALID_FIELD", "type must be a string");
    }
    if (isFloorClientType(type)) {
        const message = readFloorMessage(type, record);
        return "error" in message ? fail("INVALID_FIELD", message.error) : ok(message);
    }

    switch (type) {
        case "hello":
            return readHello(record);
        case "ping":
            return ok({ type: "ping" });
        case "request_snapshot":
            return ok({ type: "request_snapshot" });
        case "place_bet": {
            const ids = readIdFields(record, ["requestId", "roundId", "seatId", "decisionId"] as const);
            if (!ids.ok) {
                return ids;
            }
            const betChips = record.betChips;
            if (!isNonNegativeInteger(betChips)) {
                return fail("INVALID_FIELD", "betChips must be a non-negative integer");
            }
            return ok({ type, ...ids.value, betChips });
        }
        case "pass_bet": {
            const ids = readIdFields(record, ["requestId", "roundId", "seatId", "decisionId"] as const);
            return ids.ok ? ok({ type, ...ids.value }) : ids;
        }
        case "take_insurance":
        case "decline_insurance":
        case "hit":
        case "stand":
        case "double_down":
        case "split": {
            const ids = readIdFields(record, ["requestId", "roundId", "seatId", "handId"] as const);
            return ids.ok ? ok({ type, ...ids.value }) : ids;
        }
        case "visit_cashier": {
            const ids = readIdFields(record, ["requestId", "seatId"] as const);
            return ids.ok ? ok({ type, ...ids.value }) : ids;
        }
        case "leave_table":
        case "press_ready":
        case "pick_up_dice": {
            const ids = readIdFields(record, ["requestId", "roundId", "seatId"] as const);
            return ids.ok ? ok({ type, ...ids.value }) : ids;
        }
        case "place_bets": {
            const ids = readIdFields(record, ["requestId", "roundId", "seatId"] as const);
            if (!ids.ok) {
                return ids;
            }
            const bets = readChipBets(record.bets);
            return bets === null
                ? fail("INVALID_FIELD", "bets must hold a whole number of chips for each bet")
                : ok({ type, ...ids.value, bets });
        }
        case "throw_dice": {
            const ids = readIdFields(record, ["requestId", "roundId", "seatId"] as const);
            if (!ids.ok) {
                return ids;
            }
            const toss = readToss(record.toss);
            return toss === null
                ? fail("INVALID_FIELD", "toss must have a direction and a strength in whole steps")
                : ok({ type, ...ids.value, toss });
        }
        case "match_move":
        case "match_rules":
        case "match_computer":
        case "match_choice": {
            const ids = readIdFields(record, ["requestId", "roundId", "seatId"] as const);
            if (!ids.ok) {
                return ids;
            }
            const deed = readMatchDeed(record);
            return deed === null
                ? fail("INVALID_FIELD", `${type} has a field that is missing or wrong`)
                : ok({ ...deed, ...ids.value });
        }
        case "match_pose": {
            const pose = readPose(record.pose);
            return pose === null
                ? fail("INVALID_FIELD", "pose must be a short list of whole numbers")
                : ok({ type, pose });
        }
        default:
            return fail("UNKNOWN_TYPE", `Unknown message type "${type}"`);
    }
}

/**
 * Parses and validates an untrusted client message. Payload size is measured in
 * UTF-8 bytes so multibyte text cannot bypass the WebSocket limit.
 */
export function parseClientMessage(raw: string): ParseClientMessageResult {
    if (UTF8_ENCODER.encode(raw).length > MAX_WS_PAYLOAD_BYTES) {
        return fail("PAYLOAD_TOO_LARGE", `Message exceeds ${MAX_WS_PAYLOAD_BYTES} UTF-8 bytes`);
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return fail("INVALID_JSON", "Message is not valid JSON");
    }

    if (!isRecord(parsed)) {
        return fail("INVALID_FIELD", "Message must be a JSON object");
    }

    return validateClientMessageObject(parsed);
}
