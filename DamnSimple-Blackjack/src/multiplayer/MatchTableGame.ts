import type { MatchEngine } from "../core/Match";
import type { RuleSet } from "../core/RuleOptions";
import {
    deserializeMatchTable,
    MatchTable,
    newMatchTable,
    prepareMatchTableForReconnect,
    serializeMatchTable,
    TakenMatchSeat,
    takenMatchSeats,
} from "./MatchTable";
import { MatchTableResult, MatchTableRun, nextMatchDeadlineMs, refuseMatch, viewMatchTable } from "./MatchTableRun";
import type { MatchViews } from "./Protocol";
import type { ActionContext, TableAction, TableGame } from "./TableGame";

/**
 * Seats people at a game that they play against each other. The rules come from its engine, and the seats, the turns
 * and the time from here.
 * @param hasClock Left out by the page, where nobody waits for the player.
 */
export function createMatchTableGame<State extends object, Move extends object, Rules extends RuleSet<Rules>>(
    engine: MatchEngine<State, Move, Rules>,
    { hasClock } = { hasClock: true },
): TableGame<MatchTable<State, Rules>, MatchViews> {
    type Table = MatchTable<State, Rules>;

    const run = (table: Table, nowMs: number): MatchTableRun<State, Move, Rules> =>
        new MatchTableRun(engine, table, nowMs, hasClock);

    const findSeat = (table: Table, guestId: string): TakenMatchSeat | null =>
        takenMatchSeats(table).find((seat) => seat.guestId === guestId) ?? null;

    /** Carries out a message. The guest comes from the connection, never from the message. */
    const act = (
        table: Table,
        guestId: string,
        action: TableAction,
        { nowMs, randomInt }: ActionContext,
    ): MatchTableResult => {
        const seat = findSeat(table, guestId);
        if (seat === null) {
            return refuseMatch("NOT_SEATED", "You are not seated at this table.");
        }
        if (seat.seatId !== action.seatId) {
            return refuseMatch("NOT_SEAT_OWNER", "That seat does not belong to you.");
        }
        const change = run(table, nowMs);
        switch (action.type) {
            case "press_ready":
                return change.pressReady(seat, randomInt);
            case "match_move":
                return change.move(seat, action.roundId, action.move, randomInt);
            case "match_rules":
                return change.changeRules(seat, action.rules);
            case "match_computer":
                return change.seatComputer(seat, action.seatIndex, action.level, randomInt);
            case "match_choice":
                return change.choose(seat, action.absentSeatId, action.choice);
            case "leave_table":
                return change.leave(seat, randomInt);
            default:
                return refuseMatch("ILLEGAL_ACTION", "That belongs to another game.");
        }
    };

    return {
        id: engine.id,
        seatCount: engine.mostPlayers,
        createTable: (tableId, place) => newMatchTable(engine, tableId, place),
        serialize: serializeMatchTable,
        deserialize: (json) => deserializeMatchTable(engine, json),
        prepareForReconnect: prepareMatchTableForReconnect,
        seatGuest: (table, guestId, connectionId, nowMs) => run(table, nowMs).sitDown(guestId, connectionId),
        markDisconnected: (table, guestId, connectionId, nowMs) => {
            const seat = findSeat(table, guestId);
            return seat === null
                ? refuseMatch("NOT_SEATED", "You are not seated at this table.")
                : run(table, nowMs).disconnect(seat, connectionId);
        },
        act,
        advanceTimers: (table, nowMs, randomInt) => run(table, nowMs).advance(randomInt),
        computeNextDeadlineMs: nextMatchDeadlineMs,
        getLiveStakeCents: () => 0,
        buildPublicSnapshot: (table, nowMs) => viewMatchTable(engine, table, nowMs),
        buildPrivatePlayerState: (table, guestId, balanceCents, meta) => {
            const seat = findSeat(table, guestId);
            if (seat === null) {
                throw new Error(`Guest ${guestId} is not seated at table ${table.tableId}.`);
            }
            const { seatIndex, seatId } = seat;
            return {
                guestId,
                tableId: table.tableId,
                seatIndex,
                seatId,
                balanceCents,
                resetCooldownEndsAtMs: meta.resetCooldownEndsAtMs,
                hasRecoveryCode: meta.hasRecoveryCode,
            };
        },
    };
}
