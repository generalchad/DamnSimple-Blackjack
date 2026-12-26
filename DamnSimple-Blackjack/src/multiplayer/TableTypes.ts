// src/multiplayer/TableTypes.ts
import { Rank, Suit } from "../game/Card";
import { GameResult } from "../game/GameState";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../game/rules/RulesConfig";
import { Constants } from "../Constants";
import { chipsToCents } from "../core/Money";
import type { TablePlace } from "./FloorProtocol";
import { InsuranceDecision, SeatActionErrorCode, SeatStatus, TableEvent, TablePhase } from "./Protocol";
import { ServerShoe } from "./ServerShoe";

const DEFAULT_MAX_SEATS = 7;
const FALLBACK_MAX_SEATS = 6;

const DEFAULT_BETTING_WINDOW_MS = 15_000;
const DEFAULT_DEAL_CADENCE_MS = 120;
const DEFAULT_DEAL_BUFFER_MS = 400;
const DEFAULT_INSURANCE_WINDOW_MS = 10_000;
const DEFAULT_TURN_TIMEOUT_MS = 15_000;
const DEFAULT_SETTLEMENT_DISPLAY_MS = 5_000;
const DEFAULT_DISCONNECT_GRACE_MS = 30_000;
const DEFAULT_EMPTY_TABLE_CLOSE_MS = 60_000;
const DEFAULT_IDLE_MISSED_WINDOWS_LIMIT = 2;

const CARD_ID_PREFIX = "c-";
const HAND_ID_PREFIX = "h-";
const SEAT_ID_PREFIX = "s-";
const ROUND_ID_PREFIX = "r-";
const DECISION_ID_PREFIX = "d-";
const INITIAL_SEQ = 1;

/** Character reserved for ledger entry ids; every id part must not contain it. */
export const LEDGER_ENTRY_ID_SEPARATOR = ":";

/** Source of server time for the table state machine; tests inject a simulated clock. */
export interface TableClock {
    now(): number;
}

/** Authoritative timing, seat, chip and rule configuration for one table. */
export interface TableConfig {
    readonly maxSeats: number;
    readonly minBetChips: number;
    readonly startingBalanceCents: number;
    readonly bettingWindowMs: number;
    readonly dealCadenceMs: number;
    readonly dealBufferMs: number;
    readonly insuranceWindowMs: number;
    readonly turnTimeoutMs: number;
    readonly settlementDisplayMs: number;
    readonly disconnectGraceMs: number;
    readonly emptyTableCloseMs: number;
    readonly idleMissedWindowsLimit: number;
    readonly numDecks: number;
    readonly rules: RulesConfig;
}

export const DEFAULT_TABLE_CONFIG: Readonly<TableConfig> = Object.freeze({
    maxSeats: DEFAULT_MAX_SEATS,
    minBetChips: Constants.MIN_BET,
    startingBalanceCents: chipsToCents(Constants.DEFAULT_FUNDS),
    bettingWindowMs: DEFAULT_BETTING_WINDOW_MS,
    dealCadenceMs: DEFAULT_DEAL_CADENCE_MS,
    dealBufferMs: DEFAULT_DEAL_BUFFER_MS,
    insuranceWindowMs: DEFAULT_INSURANCE_WINDOW_MS,
    turnTimeoutMs: DEFAULT_TURN_TIMEOUT_MS,
    settlementDisplayMs: DEFAULT_SETTLEMENT_DISPLAY_MS,
    disconnectGraceMs: DEFAULT_DISCONNECT_GRACE_MS,
    emptyTableCloseMs: DEFAULT_EMPTY_TABLE_CLOSE_MS,
    idleMissedWindowsLimit: DEFAULT_IDLE_MISSED_WINDOWS_LIMIT,
    numDecks: Constants.DEFAULT_NUM_DECKS,
    rules: DEFAULT_RULES_CONFIG,
});

/** The Concierge refills an online player whose wallet and live bets together are below this. */
export const CONCIERGE_BELOW_CENTS = chipsToCents(100);

/** A card held by the table service. Hidden cards stay private until revealed. */
export interface InternalCard {
    id: string;
    suit: Suit;
    rank: Rank;
    faceUp: boolean;
}

/** A seat's hand with authoritative score inputs; score and softness are derived on demand. */
export interface InternalHand {
    handId: string;
    cards: InternalCard[];
    betChips: number;
    result: GameResult;
    isResolved: boolean;
    isBlackjack: boolean;
    isSplitAces: boolean;
    isSplitHand: boolean;
    isDoubled: boolean;
    payoutCents: number | null;
}

/** One table seat. Absent ids and times are `null` so the record serializes without loss. */
export interface InternalSeat {
    seatIndex: number;
    seatId: string | null;
    guestId: string | null;
    connectionId: string | null;
    status: SeatStatus;
    isSittingOut: boolean;
    disconnectedAtMs: number | null;
    cashierUntilMs: number | null;
    /** The round in which this seat last got extra time to reconnect. A seat has one turn a round. */
    turnGraceRoundId: string | null;
    missedBetWindows: number;
    lastBetChips: number;
    betDecisionId: string | null;
    betChips: number;
    passedThisRound: boolean;
    insuranceCents: number;
    insuranceDecision: InsuranceDecision;
    insurancePayoutCents: number | null;
    hands: InternalHand[];
}

/** Full private state of one table; the server persists and mutates this record only. */
export interface TableRecord {
    tableId: string;
    /** Where it stands on the casino floor. Null for a table opened by a page from before the shared floor. */
    place: TablePlace | null;
    config: TableConfig;
    seq: number;
    phase: TablePhase;
    roundId: string | null;
    roundNumber: number;
    phaseDeadlineMs: number | null;
    emptyCloseTimerId: number | null;
    emptyCloseDeadlineMs: number | null;
    shoe: ServerShoe;
    dealerCards: InternalCard[];
    dealerHoleCardId: string | null;
    seats: InternalSeat[];
    actingSeatIndex: number | null;
    actingHandId: string | null;
    nextCardSeq: number;
    nextHandSeq: number;
    nextSeatSeq: number;
    nextRoundSeq: number;
    nextDecisionSeq: number;
}

export type LedgerKind = "bet" | "double" | "split" | "insurance" | "hand_payout" | "insurance_payout";

/** One balance change to apply with a table mutation. Positive amounts credit the guest. */
export interface LedgerDelta {
    entryId: string;
    guestId: string;
    roundId: string;
    handId: string | null;
    kind: LedgerKind;
    deltaCents: number;
}

/** Result of a pure table mutation: either committed effects or an error to report. */
export type TableMutationResult =
    | {
          ok: true;
          events: TableEvent[];
          ledgerDeltas: LedgerDelta[];
          nextDeadlineMs: number | null;
          shouldCloseTable?: boolean;
      }
    | { ok: false; code: SeatActionErrorCode; message: string };

export interface LedgerEntryIdParams {
    tableId: string;
    roundId: string;
    seatId: string;
    handId: string | null;
    kind: LedgerKind;
}

/** Allocates the next opaque card id, which never encodes suit or rank. */
export function nextCardId(table: TableRecord): string {
    const id = `${CARD_ID_PREFIX}${table.nextCardSeq}`;
    table.nextCardSeq += 1;
    return id;
}

/** Allocates the next hand id. Hand ids stay unique when a round is replayed or restored. */
export function nextHandId(table: TableRecord): string {
    const id = `${HAND_ID_PREFIX}${table.nextHandSeq}`;
    table.nextHandSeq += 1;
    return id;
}

/** Allocates the next seat id so a reused seat index gets a fresh identity. */
export function nextSeatId(table: TableRecord): string {
    const id = `${SEAT_ID_PREFIX}${table.nextSeatSeq}`;
    table.nextSeatSeq += 1;
    return id;
}

/** Allocates the next round id. */
export function nextRoundId(table: TableRecord): string {
    const id = `${ROUND_ID_PREFIX}${table.nextRoundSeq}`;
    table.nextRoundSeq += 1;
    return id;
}

/** Allocates the next betting decision id so an earlier seat decision cannot match a new window. */
export function nextDecisionId(table: TableRecord): string {
    const id = `${DECISION_ID_PREFIX}${table.nextDecisionSeq}`;
    table.nextDecisionSeq += 1;
    return id;
}

function assertLedgerIdPart(value: string, label: string): void {
    if (value.length === 0) {
        throw new RangeError(`${label} must not be empty.`);
    }
    if (value.includes(LEDGER_ENTRY_ID_SEPARATOR)) {
        throw new RangeError(`${label} must not contain "${LEDGER_ENTRY_ID_SEPARATOR}": ${value}`);
    }
}

/**
 * Builds a deterministic ledger entry id from its identifying tuple. Every id part must be
 * non-empty and must not contain `LEDGER_ENTRY_ID_SEPARATOR`; a null hand id leaves its slot
 * empty so the parts remain unambiguous.
 */
export function buildLedgerEntryId(params: LedgerEntryIdParams): string {
    assertLedgerIdPart(params.tableId, "tableId");
    assertLedgerIdPart(params.roundId, "roundId");
    assertLedgerIdPart(params.seatId, "seatId");
    if (params.handId !== null) {
        assertLedgerIdPart(params.handId, "handId");
    }
    const handPart = params.handId ?? "";
    return [params.tableId, params.roundId, params.seatId, handPart, params.kind].join(LEDGER_ENTRY_ID_SEPARATOR);
}

/** True for a seat count the table layout supports. */
export function isSupportedMaxSeats(maxSeats: number): boolean {
    return maxSeats === DEFAULT_MAX_SEATS || maxSeats === FALLBACK_MAX_SEATS;
}

function assertSupportedMaxSeats(maxSeats: number): void {
    if (!isSupportedMaxSeats(maxSeats)) {
        throw new RangeError(
            `Table maxSeats must be ${FALLBACK_MAX_SEATS} or ${DEFAULT_MAX_SEATS}, received ${maxSeats}.`,
        );
    }
}

function mergeTableConfig(overrides: Partial<TableConfig>): TableConfig {
    const rules =
        overrides.rules === undefined
            ? DEFAULT_RULES_CONFIG
            : Object.freeze({ ...DEFAULT_RULES_CONFIG, ...overrides.rules });
    return Object.freeze({ ...DEFAULT_TABLE_CONFIG, ...overrides, rules });
}

/** A vacant seat at `seatIndex`. */
export function createEmptySeat(seatIndex: number): InternalSeat {
    return {
        seatIndex,
        seatId: null,
        guestId: null,
        connectionId: null,
        status: "empty",
        isSittingOut: false,
        disconnectedAtMs: null,
        cashierUntilMs: null,
        turnGraceRoundId: null,
        missedBetWindows: 0,
        lastBetChips: 0,
        betDecisionId: null,
        betChips: 0,
        passedThisRound: false,
        insuranceCents: 0,
        insuranceDecision: "ineligible",
        insurancePayoutCents: null,
        hands: [],
    };
}

/** Creates a fresh table in the Empty phase with one empty seat per configured seat. */
export function createEmptyTableRecord(
    tableId: string,
    shoe: ServerShoe,
    config: Partial<TableConfig> = {},
    place: TablePlace | null = null,
): TableRecord {
    const mergedConfig = mergeTableConfig(config);
    assertSupportedMaxSeats(mergedConfig.maxSeats);
    const seats = Array.from({ length: mergedConfig.maxSeats }, (_, seatIndex) => createEmptySeat(seatIndex));
    return {
        tableId,
        place,
        config: mergedConfig,
        seq: 0,
        phase: "Empty",
        roundId: null,
        roundNumber: 0,
        phaseDeadlineMs: null,
        emptyCloseTimerId: null,
        emptyCloseDeadlineMs: null,
        shoe,
        dealerCards: [],
        dealerHoleCardId: null,
        seats,
        actingSeatIndex: null,
        actingHandId: null,
        nextCardSeq: INITIAL_SEQ,
        nextHandSeq: INITIAL_SEQ,
        nextSeatSeq: INITIAL_SEQ,
        nextRoundSeq: INITIAL_SEQ,
        nextDecisionSeq: INITIAL_SEQ,
    };
}
