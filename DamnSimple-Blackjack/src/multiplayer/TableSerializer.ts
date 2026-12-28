// src/multiplayer/TableSerializer.ts
import { Rank, Suit } from "../game/Card";
import { GameResult } from "../game/GameState";
import { RulesConfig } from "../game/rules/RulesConfig";
import { isRoomNumber, TablePlace } from "./FloorProtocol";
import { InsuranceDecision, SeatStatus, TablePhase } from "./Protocol";
import { RandomIntFn, SerializedCard, SerializedShoe, ServerShoe } from "./ServerShoe";
import {
    BLACKJACK_GAME_ID,
    InternalCard,
    InternalHand,
    InternalSeat,
    TableConfig,
    TableRecord,
    isSupportedMaxSeats,
} from "./TableTypes";

export const SERIALIZED_TABLE_VERSION = 2;

const HALF_CHIP_TABLE_VERSION = 1;
const HALF_CHIP_FIELD = /HalfChips$/;
const CENTS_PER_HALF_CHIP = 50;

interface SerializedTableRecord {
    tableId: string;
    place: TablePlace | null;
    config: TableConfig;
    seq: number;
    phase: TablePhase;
    roundId: string | null;
    roundNumber: number;
    phaseDeadlineMs: number | null;
    emptyCloseTimerId: number | null;
    emptyCloseDeadlineMs: number | null;
    shoe: SerializedShoe;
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

interface SerializedTableEnvelope {
    /** Absent from tables saved while Blackjack was the only game. */
    game?: typeof BLACKJACK_GAME_ID;
    version: number;
    table: SerializedTableRecord;
}

const TABLE_PHASES: readonly TablePhase[] = [
    "Empty",
    "Idle",
    "Betting",
    "Dealing",
    "Insurance",
    "PlayerTurns",
    "DealerTurn",
    "Settlement",
];
const PLAYER_DECISION_PHASES: ReadonlySet<TablePhase> = new Set<TablePhase>(["Betting", "Insurance", "PlayerTurns"]);
const SEAT_STATUSES: readonly SeatStatus[] = ["empty", "occupied", "reserved", "disconnected", "leaving"];
const INSURANCE_DECISIONS: readonly InsuranceDecision[] = ["pending", "taken", "declined", "ineligible"];
const GAME_RESULTS: readonly GameResult[] = [
    GameResult.PlayerWins,
    GameResult.DealerWins,
    GameResult.Push,
    GameResult.PlayerBlackjack,
    GameResult.InProgress,
];
const SUITS: readonly Suit[] = Object.values(Suit);
const RANKS: readonly Rank[] = Object.values(Rank);

function invalid(path: string, message: string): never {
    throw new Error(`Invalid table snapshot at ${path}: ${message}`);
}

function readObject(value: unknown, path: string): Record<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        invalid(path, "expected an object.");
    }
    return value as Record<string, unknown>;
}

function readString(value: unknown, path: string): string {
    if (typeof value !== "string" || value.length === 0) {
        invalid(path, "expected a non-empty string.");
    }
    return value;
}

function readBoolean(value: unknown, path: string): boolean {
    if (typeof value !== "boolean") {
        invalid(path, "expected a boolean.");
    }
    return value;
}

function readFiniteNumber(value: unknown, path: string): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        invalid(path, "expected a finite number.");
    }
    return value;
}

function readNonNegativeNumber(value: unknown, path: string): number {
    const number = readFiniteNumber(value, path);
    if (number < 0) {
        invalid(path, "expected a non-negative number.");
    }
    return number;
}

function readInteger(value: unknown, path: string): number {
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
        invalid(path, "expected a safe integer.");
    }
    return value;
}

function readNonNegativeInteger(value: unknown, path: string): number {
    const number = readInteger(value, path);
    if (number < 0) {
        invalid(path, "expected a non-negative integer.");
    }
    return number;
}

function readPositiveInteger(value: unknown, path: string): number {
    const number = readInteger(value, path);
    if (number <= 0) {
        invalid(path, "expected a positive integer.");
    }
    return number;
}

function readNullable<T>(value: unknown, path: string, read: (v: unknown, p: string) => T): T | null {
    return value === null ? null : read(value, path);
}

function readArray<T>(value: unknown, path: string, read: (v: unknown, p: string) => T): T[] {
    if (!Array.isArray(value)) {
        invalid(path, "expected an array.");
    }
    return (value as unknown[]).map((entry, index) => read(entry, `${path}[${index}]`));
}

function readOneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
    if (typeof value !== "string" || !allowed.includes(value as T)) {
        invalid(path, `expected one of ${allowed.join(", ")}.`);
    }
    return value as T;
}

function readGameResult(value: unknown, path: string): GameResult {
    if (typeof value !== "number" || !GAME_RESULTS.includes(value as GameResult)) {
        invalid(path, "expected a valid game result.");
    }
    return value as GameResult;
}

/**
 * Rewrites a version 1 snapshot, which counted money in half-chips, in cents. Every such field
 * ended in `HalfChips`. Anything but a number passes through for the readers below to judge.
 */
function convertHalfChipFields(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map((entry) => convertHalfChipFields(entry));
    }
    if (typeof value !== "object" || value === null) {
        return value;
    }
    return Object.fromEntries(
        Object.entries(value).map(([key, field]) =>
            HALF_CHIP_FIELD.test(key)
                ? [
                      key.replace(HALF_CHIP_FIELD, "Cents"),
                      typeof field === "number" ? field * CENTS_PER_HALF_CHIP : field,
                  ]
                : [key, convertHalfChipFields(field)],
        ),
    );
}

function readRules(value: unknown, path: string): RulesConfig {
    const record = readObject(value, path);
    const at = (key: string): string => `${path}.${key}`;
    return {
        DEALER_STAND_SCORE: readNonNegativeNumber(record.DEALER_STAND_SCORE, at("DEALER_STAND_SCORE")),
        DEALER_HITS_SOFT_17: readBoolean(record.DEALER_HITS_SOFT_17, at("DEALER_HITS_SOFT_17")),
        BLACKJACK_PAYOUT_RATIO: readFiniteNumber(record.BLACKJACK_PAYOUT_RATIO, at("BLACKJACK_PAYOUT_RATIO")),
        SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: readFiniteNumber(
            record.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO,
            at("SPLIT_ACES_BLACKJACK_PAYOUT_RATIO"),
        ),
        ALLOW_DOUBLE_AFTER_SPLIT: readBoolean(record.ALLOW_DOUBLE_AFTER_SPLIT, at("ALLOW_DOUBLE_AFTER_SPLIT")),
        ALLOW_RESPLIT_ACES: readBoolean(record.ALLOW_RESPLIT_ACES, at("ALLOW_RESPLIT_ACES")),
        MAX_SPLIT_HANDS: readPositiveInteger(record.MAX_SPLIT_HANDS, at("MAX_SPLIT_HANDS")),
        INSURANCE_BET_RATIO: readFiniteNumber(record.INSURANCE_BET_RATIO, at("INSURANCE_BET_RATIO")),
        INSURANCE_PAYOUT_RATIO: readFiniteNumber(record.INSURANCE_PAYOUT_RATIO, at("INSURANCE_PAYOUT_RATIO")),
    };
}

function readConfig(value: unknown, path: string): TableConfig {
    const record = readObject(value, path);
    const at = (key: string): string => `${path}.${key}`;
    const maxSeats = readPositiveInteger(record.maxSeats, at("maxSeats"));
    if (!isSupportedMaxSeats(maxSeats)) {
        invalid(at("maxSeats"), `unsupported seat count ${maxSeats}.`);
    }
    return {
        maxSeats,
        minBetChips: readNonNegativeInteger(record.minBetChips, at("minBetChips")),
        startingBalanceCents: readNonNegativeInteger(record.startingBalanceCents, at("startingBalanceCents")),
        bettingWindowMs: readNonNegativeNumber(record.bettingWindowMs, at("bettingWindowMs")),
        dealCadenceMs: readNonNegativeNumber(record.dealCadenceMs, at("dealCadenceMs")),
        dealBufferMs: readNonNegativeNumber(record.dealBufferMs, at("dealBufferMs")),
        insuranceWindowMs: readNonNegativeNumber(record.insuranceWindowMs, at("insuranceWindowMs")),
        turnTimeoutMs: readNonNegativeNumber(record.turnTimeoutMs, at("turnTimeoutMs")),
        settlementDisplayMs: readNonNegativeNumber(record.settlementDisplayMs, at("settlementDisplayMs")),
        disconnectGraceMs: readNonNegativeNumber(record.disconnectGraceMs, at("disconnectGraceMs")),
        emptyTableCloseMs: readNonNegativeNumber(record.emptyTableCloseMs, at("emptyTableCloseMs")),
        idleMissedWindowsLimit: readNonNegativeInteger(record.idleMissedWindowsLimit, at("idleMissedWindowsLimit")),
        numDecks: readPositiveInteger(record.numDecks, at("numDecks")),
        rules: readRules(record.rules, at("rules")),
    };
}

function readCard(value: unknown, path: string): InternalCard {
    const record = readObject(value, path);
    return {
        id: readString(record.id, `${path}.id`),
        suit: readOneOf(record.suit, SUITS, `${path}.suit`),
        rank: readOneOf(record.rank, RANKS, `${path}.rank`),
        faceUp: readBoolean(record.faceUp, `${path}.faceUp`),
    };
}

function readSerializedCard(value: unknown, path: string): SerializedCard {
    const record = readObject(value, path);
    return {
        suit: readOneOf(record.suit, SUITS, `${path}.suit`),
        rank: readOneOf(record.rank, RANKS, `${path}.rank`),
    };
}

function readSerializedShoe(value: unknown, path: string): SerializedShoe {
    const record = readObject(value, path);
    return {
        numDecks: readPositiveInteger(record.numDecks, `${path}.numDecks`),
        cards: readArray(record.cards, `${path}.cards`, readSerializedCard),
        reshuffleCount: readNonNegativeInteger(record.reshuffleCount, `${path}.reshuffleCount`),
    };
}

function readHand(value: unknown, path: string): InternalHand {
    const record = readObject(value, path);
    const at = (key: string): string => `${path}.${key}`;
    return {
        handId: readString(record.handId, at("handId")),
        cards: readArray(record.cards, at("cards"), readCard),
        betChips: readNonNegativeInteger(record.betChips, at("betChips")),
        result: readGameResult(record.result, at("result")),
        isResolved: readBoolean(record.isResolved, at("isResolved")),
        isBlackjack: readBoolean(record.isBlackjack, at("isBlackjack")),
        isSplitAces: readBoolean(record.isSplitAces, at("isSplitAces")),
        isSplitHand: readBoolean(record.isSplitHand, at("isSplitHand")),
        isDoubled: readBoolean(record.isDoubled, at("isDoubled")),
        payoutCents: readNullable(record.payoutCents, at("payoutCents"), readNonNegativeInteger),
    };
}

function readSeat(value: unknown, path: string): InternalSeat {
    const record = readObject(value, path);
    const at = (key: string): string => `${path}.${key}`;
    return {
        seatIndex: readNonNegativeInteger(record.seatIndex, at("seatIndex")),
        seatId: readNullable(record.seatId, at("seatId"), readString),
        guestId: readNullable(record.guestId, at("guestId"), readString),
        connectionId: readNullable(record.connectionId, at("connectionId"), readString),
        status: readOneOf(record.status, SEAT_STATUSES, at("status")),
        isSittingOut: readBoolean(record.isSittingOut, at("isSittingOut")),
        disconnectedAtMs: readNullable(record.disconnectedAtMs, at("disconnectedAtMs"), readFiniteNumber),
        cashierUntilMs: readNullable(record.cashierUntilMs ?? null, at("cashierUntilMs"), readFiniteNumber),
        // Absent from tables saved before seats had it.
        turnGraceRoundId: readNullable(record.turnGraceRoundId ?? null, at("turnGraceRoundId"), readString),
        missedBetWindows: readNonNegativeInteger(record.missedBetWindows, at("missedBetWindows")),
        lastBetChips: readNonNegativeInteger(record.lastBetChips, at("lastBetChips")),
        betDecisionId: readNullable(record.betDecisionId, at("betDecisionId"), readString),
        betChips: readNonNegativeInteger(record.betChips, at("betChips")),
        passedThisRound: readBoolean(record.passedThisRound, at("passedThisRound")),
        insuranceCents: readNonNegativeInteger(record.insuranceCents, at("insuranceCents")),
        insuranceDecision: readOneOf(record.insuranceDecision, INSURANCE_DECISIONS, at("insuranceDecision")),
        insurancePayoutCents: readNullable(
            record.insurancePayoutCents,
            at("insurancePayoutCents"),
            readNonNegativeInteger,
        ),
        hands: readArray(record.hands, at("hands"), readHand),
    };
}

function readPlace(value: unknown, path: string): TablePlace {
    const record = readObject(value, path);
    if (!isRoomNumber(record.room)) {
        invalid(`${path}.room`, "expected a room number.");
    }
    return { room: record.room, stationId: readString(record.stationId, `${path}.stationId`) };
}

function readTableRecord(value: unknown, randomInt: RandomIntFn): TableRecord {
    const record = readObject(value, "table");
    const at = (key: string): string => `table.${key}`;
    const tableId = readString(record.tableId, at("tableId"));
    const place = readNullable(record.place ?? null, at("place"), readPlace);
    const config = readConfig(record.config, at("config"));
    const seq = readNonNegativeInteger(record.seq, at("seq"));
    const phase = readOneOf(record.phase, TABLE_PHASES, at("phase"));
    const roundId = readNullable(record.roundId, at("roundId"), readString);
    const roundNumber = readNonNegativeInteger(record.roundNumber, at("roundNumber"));
    const phaseDeadlineMs = readNullable(record.phaseDeadlineMs, at("phaseDeadlineMs"), readFiniteNumber);
    const emptyCloseTimerId = readNullable(record.emptyCloseTimerId, at("emptyCloseTimerId"), readNonNegativeInteger);
    const emptyCloseDeadlineMs = readNullable(
        record.emptyCloseDeadlineMs,
        at("emptyCloseDeadlineMs"),
        readFiniteNumber,
    );
    const shoeData = readSerializedShoe(record.shoe, at("shoe"));
    const dealerCards = readArray(record.dealerCards, at("dealerCards"), readCard);
    const dealerHoleCardId = readNullable(record.dealerHoleCardId, at("dealerHoleCardId"), readString);
    const seats = readArray(record.seats, at("seats"), readSeat);
    if (seats.length !== config.maxSeats) {
        invalid(at("seats"), `expected ${config.maxSeats} seats, found ${seats.length}.`);
    }
    seats.forEach((seat, index) => {
        if (seat.seatIndex !== index) {
            invalid(`${at("seats")}[${index}].seatIndex`, `expected ${index}, found ${seat.seatIndex}.`);
        }
    });
    const actingSeatIndex = readNullable(record.actingSeatIndex, at("actingSeatIndex"), readNonNegativeInteger);
    const actingHandId = readNullable(record.actingHandId, at("actingHandId"), readString);
    const nextCardSeq = readNonNegativeInteger(record.nextCardSeq, at("nextCardSeq"));
    const nextHandSeq = readNonNegativeInteger(record.nextHandSeq, at("nextHandSeq"));
    const nextSeatSeq = readNonNegativeInteger(record.nextSeatSeq, at("nextSeatSeq"));
    const nextRoundSeq = readNonNegativeInteger(record.nextRoundSeq, at("nextRoundSeq"));
    const nextDecisionSeq = readNonNegativeInteger(record.nextDecisionSeq, at("nextDecisionSeq"));

    return {
        game: BLACKJACK_GAME_ID,
        tableId,
        place,
        config,
        seq,
        phase,
        roundId,
        roundNumber,
        phaseDeadlineMs,
        emptyCloseTimerId,
        emptyCloseDeadlineMs,
        shoe: ServerShoe.deserialize(shoeData, randomInt),
        dealerCards,
        dealerHoleCardId,
        seats,
        actingSeatIndex,
        actingHandId,
        nextCardSeq,
        nextHandSeq,
        nextSeatSeq,
        nextRoundSeq,
        nextDecisionSeq,
    };
}

/** Serializes the full private table state into a versioned JSON envelope. */
export function serializeTable(table: TableRecord): string {
    const envelope: SerializedTableEnvelope = {
        game: BLACKJACK_GAME_ID,
        version: SERIALIZED_TABLE_VERSION,
        table: {
            tableId: table.tableId,
            place: table.place,
            config: table.config,
            seq: table.seq,
            phase: table.phase,
            roundId: table.roundId,
            roundNumber: table.roundNumber,
            phaseDeadlineMs: table.phaseDeadlineMs,
            emptyCloseTimerId: table.emptyCloseTimerId,
            emptyCloseDeadlineMs: table.emptyCloseDeadlineMs,
            shoe: table.shoe.serialize(),
            dealerCards: table.dealerCards,
            dealerHoleCardId: table.dealerHoleCardId,
            seats: table.seats,
            actingSeatIndex: table.actingSeatIndex,
            actingHandId: table.actingHandId,
            nextCardSeq: table.nextCardSeq,
            nextHandSeq: table.nextHandSeq,
            nextSeatSeq: table.nextSeatSeq,
            nextRoundSeq: table.nextRoundSeq,
            nextDecisionSeq: table.nextDecisionSeq,
        },
    };
    return JSON.stringify(envelope);
}

/**
 * Parses and validates a serialized table snapshot, including one saved before money moved to
 * cents, so a round survives the upgrade. Throws a descriptive Error for corruption
 * or an unsupported schema version, constructing nothing until every field is validated.
 */
export function deserializeTable(json: string, randomInt: RandomIntFn): TableRecord {
    let parsed: unknown;
    try {
        parsed = JSON.parse(json);
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Invalid table snapshot JSON: ${reason}`);
    }

    const envelope = readObject(parsed, "snapshot");
    const version = envelope.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) {
        throw new Error("Invalid table snapshot version: expected a safe integer.");
    }
    if (version === HALF_CHIP_TABLE_VERSION) {
        return readTableRecord(convertHalfChipFields(envelope.table), randomInt);
    }
    if (version !== SERIALIZED_TABLE_VERSION) {
        throw new Error(`Unsupported table snapshot version ${version}; expected ${SERIALIZED_TABLE_VERSION}.`);
    }
    return readTableRecord(envelope.table, randomInt);
}

/**
 * Gives connected players a fresh reconnect window after a restart without changing wagers or
 * cards. A phase that waits on a player decision gets at least the grace window; the deal and
 * settlement display deadlines are left alone, since nobody can act during them.
 */
export function prepareRestoredTableForReconnect(table: TableRecord, restartNowMs: number): void {
    for (const seat of table.seats) {
        if (seat.status === "reserved") {
            seat.connectionId = null;
        }
        if (seat.status === "occupied") {
            seat.status = "disconnected";
            seat.disconnectedAtMs = restartNowMs;
            seat.connectionId = null;
        }
    }
    if (table.phaseDeadlineMs !== null && PLAYER_DECISION_PHASES.has(table.phase)) {
        const graceDeadlineMs = restartNowMs + table.config.disconnectGraceMs;
        table.phaseDeadlineMs = Math.max(table.phaseDeadlineMs, graceDeadlineMs);
    }
}
