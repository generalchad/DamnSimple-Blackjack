import { MATCH_LEVELS, MatchEngine, MatchLevel } from "../core/Match";
import { readRules, RuleSet, standardRules } from "../core/RuleOptions";
import type { TablePlace } from "./FloorProtocol";
import type { MatchEnding, MatchPhase, MatchResult, MatchSeatStatus } from "./MatchProtocol";
import {
    invalid,
    readArray,
    readBoolean,
    readNonNegativeInteger,
    readNullable,
    readObject,
    readOneOf,
    readPlace,
    readString,
} from "./SavedFields";
import type { GameTable } from "./TableGame";
import { MATCH_WAIT_MS } from "./TableTimes";

const TABLE_VERSION = 1;
const PHASES: readonly MatchPhase[] = ["Empty", "Waiting", "Playing"];
const SEAT_STATUSES: readonly MatchSeatStatus[] = ["empty", "occupied", "disconnected"];
const ENDINGS: readonly MatchEnding[] = ["played", "left", "stopped"];

export interface MatchSeat {
    readonly seatIndex: number;
    /** Different each time somebody sits down, so that a match never passes from one person to the next. */
    seatId: string | null;
    /** Null for the computer. */
    guestId: string | null;
    connectionId: string | null;
    status: MatchSeatStatus;
    computer: MatchLevel | null;
    isReady: boolean;
    /** The computer plays for this person until they are back. */
    hasStandIn: boolean;
    /** Moves in a row that the computer made because the time ran out. */
    missedMoves: number;
    /** Until when the others wait for this person, or null while there is no need to. */
    waitUntilMs: number | null;
}

export type TakenMatchSeat = MatchSeat & { seatId: string };

/** Everything the server keeps of a table where people play a match. The page keeps the same for a solo one. */
export interface MatchTable<State extends object = object, Rules = object> extends GameTable {
    readonly game: string;
    readonly tableId: string;
    readonly place: TablePlace | null;
    seq: number;
    phase: MatchPhase;
    emptyCloseTimerId: number | null;
    emptyCloseDeadlineMs: number | null;
    rules: Rules;
    seats: MatchSeat[];
    hostSeatId: string | null;
    nextSeatNumber: number;
    matchNumber: number;
    moveNumber: number;
    /** The seats of the match, by the engine's player numbers. */
    players: string[];
    /** The seat that began the last match, so that another one begins the next. */
    firstSeatIndex: number | null;
    state: State | null;
    result: MatchResult | null;
    turnStartsAtMs: number | null;
    /** When a person runs out of time. */
    turnDeadlineMs: number | null;
    computerMovesAtMs: number | null;
    /** Since when the match has stood still, because whoever has to move is not there. */
    pausedAtMs: number | null;
    readyDeadlineMs: number | null;
}

export function newMatchSeat(seatIndex: number): MatchSeat {
    return {
        seatIndex,
        seatId: null,
        guestId: null,
        connectionId: null,
        status: "empty",
        computer: null,
        isReady: false,
        hasStandIn: false,
        missedMoves: 0,
        waitUntilMs: null,
    };
}

export function newMatchTable<State extends object, Move extends object, Rules extends RuleSet<Rules>>(
    engine: MatchEngine<State, Move, Rules>,
    tableId: string,
    place: TablePlace | null,
): MatchTable<State, Rules> {
    return {
        game: engine.id,
        tableId,
        place,
        seq: 1,
        phase: "Empty",
        emptyCloseTimerId: null,
        emptyCloseDeadlineMs: null,
        rules: standardRules(engine.ruleList),
        seats: Array.from({ length: engine.mostPlayers }, (_, seatIndex) => newMatchSeat(seatIndex)),
        hostSeatId: null,
        nextSeatNumber: 1,
        matchNumber: 0,
        moveNumber: 0,
        players: [],
        firstSeatIndex: null,
        state: null,
        result: null,
        turnStartsAtMs: null,
        turnDeadlineMs: null,
        computerMovesAtMs: null,
        pausedAtMs: null,
        readyDeadlineMs: null,
    };
}

export function takenMatchSeats({ seats }: Pick<MatchTable, "seats">): TakenMatchSeat[] {
    return seats.filter((seat): seat is TakenMatchSeat => seat.seatId !== null);
}

/** The seats that people have, whether they are there or not. */
export function peopleAt(table: Pick<MatchTable, "seats">): TakenMatchSeat[] {
    return takenMatchSeats(table).filter(({ computer }) => computer === null);
}

/** Changes with every match and every move, so that a message meant for an earlier one is noticed. */
export function matchRoundId({ matchNumber, moveNumber }: Pick<MatchTable, "matchNumber" | "moveNumber">): string {
    return `m-${matchNumber}-${moveNumber}`;
}

export function serializeMatchTable(table: MatchTable): string {
    const { game, ...rest } = table;
    return JSON.stringify({ game, version: TABLE_VERSION, table: rest });
}

function readSeat(value: unknown, path: string): MatchSeat {
    const record = readObject(value, path);
    const at = (name: string): string => `${path}.${name}`;
    const seat: MatchSeat = {
        seatIndex: readNonNegativeInteger(record.seatIndex, at("seatIndex")),
        seatId: readNullable(record.seatId, at("seatId"), readString),
        guestId: readNullable(record.guestId, at("guestId"), readString),
        connectionId: readNullable(record.connectionId, at("connectionId"), readString),
        status: readOneOf(record.status, SEAT_STATUSES, at("status")),
        computer: readNullable(record.computer, at("computer"), (level, name) => readOneOf(level, MATCH_LEVELS, name)),
        isReady: readBoolean(record.isReady, at("isReady")),
        hasStandIn: readBoolean(record.hasStandIn, at("hasStandIn")),
        missedMoves: readNonNegativeInteger(record.missedMoves, at("missedMoves")),
        waitUntilMs: readNullable(record.waitUntilMs, at("waitUntilMs"), readNonNegativeInteger),
    };
    const isTaken = seat.status !== "empty";
    const isPerson = isTaken && seat.computer === null;
    if ((seat.seatId !== null) !== isTaken || (seat.guestId !== null) !== isPerson) {
        invalid(path, "expected a seat that is empty, a person's or the computer's.");
    }
    return seat;
}

function readResult(value: unknown, path: string): MatchResult {
    const record = readObject(value, path);
    return {
        ending: readOneOf(record.ending, ENDINGS, `${path}.ending`),
        winnerSeatId: readNullable(record.winnerSeatId, `${path}.winnerSeatId`, readString),
    };
}

/**
 * Restores a saved table. It throws for one whose seats cannot be right. A match that no longer fits the game's rules
 * is cleared away instead, so that a change to a game cannot keep the service from starting.
 */
export function deserializeMatchTable<State extends object, Move extends object, Rules extends RuleSet<Rules>>(
    engine: MatchEngine<State, Move, Rules>,
    json: string,
): MatchTable<State, Rules> {
    const envelope = readObject(JSON.parse(json), "envelope");
    if (envelope.game !== engine.id || envelope.version !== TABLE_VERSION) {
        invalid("envelope", `expected a table of ${engine.id}, version ${TABLE_VERSION}.`);
    }
    const record = readObject(envelope.table, "table");
    const at = (name: string): string => `table.${name}`;
    const count = (name: string): number => readNonNegativeInteger(record[name], at(name));
    const countOrNull = (name: string): number | null => readNullable(record[name], at(name), readNonNegativeInteger);
    const seats = readArray(record.seats, at("seats"), readSeat);
    if (seats.length !== engine.mostPlayers || seats.some(({ seatIndex }, index) => seatIndex !== index)) {
        invalid(at("seats"), "expected every seat in order.");
    }
    const rules = readRules(engine.ruleList, record.rules);
    const players = readArray(record.players, at("players"), readString);
    const table: MatchTable<State, Rules> = {
        game: engine.id,
        tableId: readString(record.tableId, at("tableId")),
        place: readNullable(record.place, at("place"), readPlace),
        seq: count("seq"),
        phase: readOneOf(record.phase, PHASES, at("phase")),
        emptyCloseTimerId: countOrNull("emptyCloseTimerId"),
        emptyCloseDeadlineMs: countOrNull("emptyCloseDeadlineMs"),
        rules,
        seats,
        hostSeatId: readNullable(record.hostSeatId, at("hostSeatId"), readString),
        nextSeatNumber: count("nextSeatNumber"),
        matchNumber: count("matchNumber"),
        moveNumber: count("moveNumber"),
        players,
        firstSeatIndex: countOrNull("firstSeatIndex"),
        state: record.state === null ? null : engine.readMatch(record.state, rules, players.length),
        result: readNullable(record.result, at("result"), readResult),
        turnStartsAtMs: countOrNull("turnStartsAtMs"),
        turnDeadlineMs: countOrNull("turnDeadlineMs"),
        computerMovesAtMs: countOrNull("computerMovesAtMs"),
        pausedAtMs: countOrNull("pausedAtMs"),
        readyDeadlineMs: countOrNull("readyDeadlineMs"),
    };
    const seatIds = new Set(seats.map(({ seatId }) => seatId));
    const isSound =
        table.phase !== "Playing" ||
        (table.state !== null &&
            engine.turnOf(table.state) !== null &&
            players.length >= engine.fewestPlayers &&
            players.every((seatId) => seatIds.has(seatId)));
    return isSound ? table : clearedOfMatch(table);
}

function clearedOfMatch<State extends object, Rules>(table: MatchTable<State, Rules>): MatchTable<State, Rules> {
    return {
        ...table,
        phase: "Waiting",
        players: [],
        state: null,
        result: null,
        turnStartsAtMs: null,
        turnDeadlineMs: null,
        computerMovesAtMs: null,
        pausedAtMs: null,
        seats: table.seats.map((seat) => ({ ...seat, isReady: false, hasStandIn: false, missedMoves: 0 })),
    };
}

/** Holds every seat after a restart. The service dropped the players, so each of them gets the full time to return. */
export function prepareMatchTableForReconnect(table: MatchTable, nowMs: number): void {
    for (const seat of peopleAt(table)) {
        seat.connectionId = null;
        seat.status = "disconnected";
        seat.isReady = false;
        seat.waitUntilMs = seat.hasStandIn ? null : nowMs + MATCH_WAIT_MS;
    }
    table.turnDeadlineMs = null;
    table.computerMovesAtMs = null;
    table.readyDeadlineMs = null;
    table.pausedAtMs = table.phase === "Playing" ? nowMs : null;
}
