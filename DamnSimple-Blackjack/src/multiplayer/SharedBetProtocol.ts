import type { RuleValue } from "../core/RuleOptions";
import { ChipBets, isBetSize, SeatCents, SharedBetState } from "../core/SharedBets";
import { isRecord } from "../utils/isRecord";
import type { PrivateSeatState, SeatStatus, TableEventBase } from "./Protocol";

/** What crosses the wire for the games in which every seat bets on the same cards or dice. */

export type SharedBetPhase =
    | "Empty"
    /** Everyone with a seat is away and no bet is undecided. */
    | "Idle"
    | "Betting"
    /** Betting is closed and a player has the dice. */
    | "Throwing";

/** Directions run from this far left, below zero, to this far right. Zero is straight ahead. */
export const FARTHEST_TOSS_DIRECTION = 4;
/** Strengths run from 1, a gentle throw, to this. */
export const HARDEST_TOSS = 5;

/** How a player threw the dice. It decides how they fly for everyone, and never what they show. */
export interface Toss {
    readonly direction: number;
    readonly strength: number;
}

/** Whose turn it is to throw. */
export interface Thrower {
    readonly seatId: string;
    /** Whether they have picked up the dice. */
    readonly isHolding: boolean;
}

/** A seat that somebody has. */
export interface SharedBetSeatView {
    readonly seatIndex: number;
    readonly seatId: string;
    readonly status: SeatStatus;
    /** Whether they want the round to go on without waiting for the time to run out. */
    readonly isReady: boolean;
}

export interface SharedBetSnapshot {
    readonly protocolVersion: number;
    readonly game: string;
    readonly tableId: string;
    readonly maxSeats: number;
    readonly seq: number;
    readonly phase: SharedBetPhase;
    readonly roundId: string;
    readonly phaseDeadlineMs: number | null;
    readonly serverNowMs: number;
    /** The rules this table plays by, for the players to read before they bet. */
    readonly rules: Readonly<Record<string, RuleValue>>;
    /** The game's own table: the bets of every seat, the last round and, in Craps, the point. */
    readonly state: SharedBetState;
    readonly seats: readonly SharedBetSeatView[];
    readonly thrower: Thrower | null;
}

export type SharedBetEvent = TableEventBase &
    (
        | {
              /** Somebody sat down, dropped, came back or pressed Ready. A seat that is now "empty" is gone. */
              readonly type: "seat_changed";
              readonly seat: SharedBetSeatView;
          }
        | {
              /** All of a seat's bets as they now lie. */
              readonly type: "bets_changed";
              readonly seatId: string;
              readonly bets: ChipBets;
          }
        | {
              /** The table moved on. When betting opens, nobody is ready yet. */
              readonly type: "stage_changed";
              readonly phase: SharedBetPhase;
              readonly roundId: string;
              readonly phaseDeadlineMs: number | null;
              readonly thrower: Thrower | null;
          }
        | { readonly type: "thrower_changed"; readonly thrower: Thrower | null }
        | {
              /** The cards or dice were drawn and every seat was settled. */
              readonly type: "round_played";
              readonly roundId: string;
              readonly state: SharedBetState;
              readonly payoutsCents: SeatCents;
              /** Null when nobody threw, or when it was done for a player who took too long. */
              readonly toss: Toss | null;
          }
    );

export interface SharedBetPrivateState extends PrivateSeatState {
    readonly legalActions: {
        readonly canBet: boolean;
        readonly canPressReady: boolean;
        readonly canThrow: boolean;
        readonly canLeave: boolean;
        /** Some bets cannot be taken down, so they play on after the player leaves. */
        readonly leaveRequiresWarning: boolean;
        readonly canResetChips: boolean;
    };
}

interface SeatRequestIds {
    requestId: string;
    roundId: string;
    seatId: string;
}

export type SharedBetClientMessage =
    /** All the bets the player wants on the table, in place of the ones there. */
    | ({ type: "place_bets"; bets: ChipBets } & SeatRequestIds)
    | ({ type: "press_ready" } & SeatRequestIds)
    | ({ type: "pick_up_dice" } & SeatRequestIds)
    | ({ type: "throw_dice"; toss: Toss } & SeatRequestIds);

/** Reads the chips on each bet, or returns null. Which bets there are is for the game to say. */
export function readChipBets(value: unknown): ChipBets | null {
    return isRecord(value) && Object.values(value).every(isBetSize) ? (value as ChipBets) : null;
}

export function readToss(value: unknown): Toss | null {
    if (!isRecord(value)) {
        return null;
    }
    const { direction, strength } = value;
    const isToss =
        isWholeStep(direction, -FARTHEST_TOSS_DIRECTION, FARTHEST_TOSS_DIRECTION) &&
        isWholeStep(strength, 1, HARDEST_TOSS);
    return isToss ? { direction, strength } : null;
}

function isWholeStep(value: unknown, least: number, most: number): value is number {
    return Number.isInteger(value) && (value as number) >= least && (value as number) <= most;
}
