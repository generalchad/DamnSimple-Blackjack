// src/multiplayer/BlackjackTableGame.ts
import {
    advanceTimers,
    computeNextDeadlineMs,
    findSeatByGuest,
    markDisconnected,
    passBet,
    placeBet,
    requestLeave,
    seatGuest,
    visitCashier,
} from "./TableEngine";
import type { BlackjackViews } from "./Protocol";
import type { ActionContext, TableAction, TableGame } from "./TableGame";
import { declineInsurance, playerDouble, playerHit, playerSplit, playerStand, takeInsurance } from "./TableRoundFlow";
import { fail } from "./TableShared";
import { deserializeTable, prepareRestoredTableForReconnect, serializeTable } from "./TableSerializer";
import { BLACKJACK_GAME_ID, TableMutationResult, TableRecord, createEmptyTableRecord } from "./TableTypes";
import { buildPrivatePlayerState, buildPublicSnapshot, liveStakeCents } from "./TableViewBuilder";

/** Carries out a message. The guest comes from the connection, never from the message. */
function act(
    table: TableRecord,
    guestId: string,
    action: TableAction,
    { balanceCents, nowMs }: ActionContext,
): TableMutationResult {
    const request = { ...action, guestId };
    switch (request.type) {
        case "place_bet":
            return placeBet(table, request, balanceCents, nowMs);
        case "pass_bet":
            return passBet(table, request, nowMs);
        case "take_insurance":
            return takeInsurance(table, request, balanceCents, nowMs);
        case "decline_insurance":
            return declineInsurance(table, request, nowMs);
        case "hit":
            return playerHit(table, request, nowMs);
        case "stand":
            return playerStand(table, request, nowMs);
        case "double_down":
            return playerDouble(table, request, balanceCents, nowMs);
        case "split":
            return playerSplit(table, request, balanceCents, nowMs);
        case "visit_cashier":
            return visitCashier(table, request, nowMs);
        case "leave_table":
            return requestLeave(table, request, nowMs);
        case "place_bets":
        case "press_ready":
        case "pick_up_dice":
        case "throw_dice":
        case "match_move":
        case "match_rules":
        case "match_computer":
        case "match_choice":
            return fail("ILLEGAL_ACTION", "That belongs to another game.");
    }
}

export const BLACKJACK_TABLE_GAME: TableGame<TableRecord, BlackjackViews> = {
    id: BLACKJACK_GAME_ID,
    createTable: (tableId, place, { createShoe, tableConfig }) =>
        createEmptyTableRecord(tableId, createShoe(), tableConfig, place),
    serialize: serializeTable,
    deserialize: deserializeTable,
    prepareForReconnect: prepareRestoredTableForReconnect,
    seatGuest,
    markDisconnected,
    act,
    advanceTimers,
    computeNextDeadlineMs,
    getLiveStakeCents: (table, guestId) => {
        const seat = findSeatByGuest(table, guestId);
        return seat === null ? 0 : liveStakeCents(table, seat);
    },
    buildPublicSnapshot,
    buildPrivatePlayerState,
};
