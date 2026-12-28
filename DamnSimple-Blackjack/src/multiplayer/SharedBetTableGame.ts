import { chipsToCents } from "../core/Money";
import type { RuleSet, RuleValue } from "../core/RuleOptions";
import { ChipBets, SharedBetState, stakeCents, totalChips } from "../core/SharedBets";
import { canResetChips, runnerAvailableAtMs } from "./ChipHelp";
import { PROTOCOL_VERSION, SharedBetViews } from "./Protocol";
import type { SharedBetSnapshot } from "./SharedBetProtocol";
import {
    deserializeSharedBetTable,
    newSharedBetTable,
    prepareSharedBetTableForReconnect,
    roundIdOf,
    serializeSharedBetTable,
    SharedBetTable,
    takenSeats,
    TakenSeat,
} from "./SharedBetTable";
import {
    nextDeadlineMs,
    refuse,
    SharedBetGameSetup,
    SharedBetResult,
    SharedBetTableRun,
    throwerOf,
    viewSeat,
} from "./SharedBetTableRun";
import type { ActionContext, TableAction, TableGame } from "./TableGame";

const DEFAULT_SEATS = 7;

/** Puts a game with shared bets online. The rules come from its engine, and the time and the seats from here. */
export function createSharedBetTableGame<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
>(setup: SharedBetGameSetup<Bets, State, Rules>): TableGame<SharedBetTable<State, Rules>, SharedBetViews> {
    type Table = SharedBetTable<State, Rules>;
    const { engine } = setup;

    const run = (table: Table, nowMs: number): SharedBetTableRun<Bets, State, Rules> =>
        new SharedBetTableRun(setup, table, nowMs);

    const findSeat = (table: Table, guestId: string): TakenSeat | null =>
        takenSeats(table).find((seat) => seat.guestId === guestId) ?? null;

    /** Carries out a message. The guest comes from the connection, never from the message. */
    const act = (
        table: Table,
        guestId: string,
        action: TableAction,
        { balanceCents, nowMs, randomInt }: ActionContext,
    ): SharedBetResult => {
        const seat = findSeat(table, guestId);
        if (seat === null) {
            return refuse("NOT_SEATED", "You are not seated at this table.");
        }
        if (seat.seatId !== action.seatId) {
            return refuse("NOT_SEAT_OWNER", "That seat does not belong to you.");
        }
        switch (action.type) {
            case "place_bets":
                return run(table, nowMs).placeBets(seat, action.roundId, action.bets, balanceCents);
            case "press_ready":
                return run(table, nowMs).pressReady(seat, action.roundId);
            case "pick_up_dice":
                return run(table, nowMs).pickUpDice(seat, action.roundId);
            case "throw_dice":
                return run(table, nowMs).throwDice(seat, action.roundId, action.toss, randomInt);
            case "visit_cashier":
                return run(table, nowMs).visitCashier(seat);
            case "leave_table":
                return run(table, nowMs).leave(seat);
            default:
                return refuse("ILLEGAL_ACTION", "That belongs to another game.");
        }
    };

    const buildPublicSnapshot = (table: Table, nowMs: number): SharedBetSnapshot => ({
        protocolVersion: PROTOCOL_VERSION,
        game: table.game,
        tableId: table.tableId,
        maxSeats: table.seats.length,
        seq: table.seq,
        phase: table.phase,
        roundId: roundIdOf(table),
        phaseDeadlineMs: table.phaseDeadlineMs,
        serverNowMs: nowMs,
        rules: table.rules as Readonly<Record<string, RuleValue>>,
        state: setup.toPublic(table.state),
        seats: takenSeats(table).map(viewSeat),
        thrower: throwerOf(table),
    });

    return {
        id: engine.id,
        createTable: (tableId, place, { tableConfig: { maxSeats = DEFAULT_SEATS }, randomInt }) =>
            newSharedBetTable(engine, { tableId, place, maxSeats }, randomInt),
        serialize: serializeSharedBetTable,
        deserialize: (json, randomInt) => deserializeSharedBetTable(engine, json, randomInt),
        prepareForReconnect: prepareSharedBetTableForReconnect,
        seatGuest: (table, guestId, connectionId, nowMs) => run(table, nowMs).sitDown(guestId, connectionId),
        markDisconnected: (table, guestId, connectionId, nowMs) => {
            const seat = findSeat(table, guestId);
            return seat === null
                ? refuse("NOT_SEATED", "You are not seated at this table.")
                : run(table, nowMs).disconnect(seat, connectionId);
        },
        act,
        advanceTimers: (table, nowMs, randomInt) => run(table, nowMs).advance(randomInt),
        computeNextDeadlineMs: nextDeadlineMs,
        getLiveStakeCents: (table, guestId) => {
            const seat = findSeat(table, guestId);
            return seat === null ? 0 : stakeCents(table.state, seat.seatId) + (table.owedCents[seat.seatId] ?? 0);
        },
        buildPublicSnapshot,
        buildPrivatePlayerState: (table, guestId, balanceCents, meta, nowMs) => {
            const seat = findSeat(table, guestId);
            if (seat === null) {
                throw new Error(`Guest ${guestId} is not seated at table ${table.tableId}.`);
            }
            const { seatIndex, seatId, status, heldUntilMs } = seat;
            const chips = { balanceCents, stakeCents: stakeCents(table.state, seatId) };
            const isPresent = status === "occupied";
            const canBet = isPresent && table.phase === "Betting";
            return {
                guestId,
                tableId: table.tableId,
                seatIndex,
                seatId,
                balanceCents,
                cashierUntilMs: status === "reserved" ? heldUntilMs : null,
                resetCooldownEndsAtMs: meta.resetCooldownEndsAtMs,
                runnerAvailableAtMs: runnerAvailableAtMs(chips, meta, nowMs),
                hasRecoveryCode: meta.hasRecoveryCode,
                legalActions: {
                    canBet,
                    canPressReady: canBet && !seat.isReady,
                    canThrow: isPresent && table.phase === "Throwing" && table.throwerSeatId === seatId,
                    canLeave: status !== "leaving",
                    leaveRequiresWarning: totalChips(engine.betsToPlayOut(table.state, seatId)) > 0,
                    canResetChips: canResetChips(chips, chipsToCents(engine.smallestBet), meta, nowMs),
                },
            };
        },
    };
}
