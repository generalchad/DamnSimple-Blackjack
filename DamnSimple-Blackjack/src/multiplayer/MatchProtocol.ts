import { MATCH_LEVELS, MatchLevel } from "../core/Match";
import type { RuleValue } from "../core/RuleOptions";
import { isRecord } from "../utils/isRecord";
import type { PrivateSeatState, TableEventBase } from "./Protocol";

/** What crosses the wire for the games that players play against each other. */

export type MatchPhase =
    | "Empty"
    /** Players sit down, choose the rules and press Ready. The last match still lies on the table. */
    | "Waiting"
    | "Playing";

export type MatchSeatStatus = "empty" | "occupied" | "disconnected";

/** What to do about a player who is not there: wait longer, let the computer play for them, or stop the match. */
export const MATCH_CHOICES = ["wait", "computer", "end"] as const;
export type MatchChoice = (typeof MATCH_CHOICES)[number];

/** A seat that a person or the computer has. */
export interface MatchSeatView {
    readonly seatIndex: number;
    readonly seatId: string;
    readonly status: MatchSeatStatus;
    /** How well the computer plays that has this seat, or null for a person. */
    readonly computer: MatchLevel | null;
    readonly isReady: boolean;
    /** The computer plays for this person until they are back. */
    readonly hasStandIn: boolean;
    /** Until when the others wait for this person. Once it has passed, they may choose what to do. */
    readonly waitUntilMs: number | null;
}

export type MatchEnding =
    | "played"
    /** Everyone else left. */
    | "left"
    /** The others stopped waiting for somebody, so nobody lost. */
    | "stopped";

export interface MatchResult {
    readonly ending: MatchEnding;
    /** Null for a draw, and for a match that was stopped. */
    readonly winnerSeatId: string | null;
}

/** Everything that players may see of a table. It is sent whole after each change. */
export interface MatchSnapshot {
    readonly protocolVersion: number;
    readonly game: string;
    readonly tableId: string;
    readonly maxSeats: number;
    readonly seq: number;
    readonly phase: MatchPhase;
    /** Names the match and the move, so that a move sent twice is made once. */
    readonly roundId: string;
    readonly serverNowMs: number;
    readonly rules: Readonly<Record<string, RuleValue>>;
    readonly seats: readonly MatchSeatView[];
    /** The player who chooses the rules and the computer's seats, because they sat down first. */
    readonly hostSeatId: string | null;
    /** The seats of the match, by the engine's player numbers. */
    readonly players: readonly string[];
    /** The match as the engine has it, or null before the first one. */
    readonly state: object | null;
    readonly turnSeatId: string | null;
    /** When the last move has been watched, and when the time for the next one runs out. */
    readonly turnStartsAtMs: number | null;
    readonly turnDeadlineMs: number | null;
    /** When a player who is not ready loses their seat, because somebody else waits for them. */
    readonly readyDeadlineMs: number | null;
    /** How the last match ended, while no other is played. */
    readonly result: MatchResult | null;
}

/** A move that was just made. */
export interface PlayedMove {
    readonly seatId: string;
    readonly move: object;
}

/** The only event: the table as it is now, and the move that brought it here, if one did. */
export type MatchEvent = TableEventBase & {
    readonly type: "match_updated";
    readonly table: Omit<MatchSnapshot, "seq" | "tableId" | "serverNowMs">;
    readonly played: PlayedMove | null;
};

export type MatchPrivateState = PrivateSeatState;

interface SeatRequestIds {
    requestId: string;
    roundId: string;
    seatId: string;
}

export type MatchClientMessage =
    | ({ type: "match_move"; move: object } & SeatRequestIds)
    | ({ type: "match_rules"; rules: object } & SeatRequestIds)
    /** Gives a free seat to the computer, or takes it back with a level of null. */
    | ({ type: "match_computer"; seatIndex: number; level: MatchLevel | null } & SeatRequestIds)
    | ({ type: "match_choice"; absentSeatId: string; choice: MatchChoice } & SeatRequestIds);

type WithoutIds<Message> = Message extends unknown ? Omit<Message, keyof SeatRequestIds> : never;

/** How often a player may show the others what their hands and feet are doing. */
export const POSE_MS = 250;
const MOST_POSE_NUMBERS = 16;
const LARGEST_POSE_NUMBER = 1_000_000;

/**
 * What a player's figure is doing, in numbers that only their game can read. The table passes it on to the others and
 * keeps nothing of it, because it only makes a picture and never decides anything.
 */
export type Pose = readonly number[];

export interface MatchPoseMessage {
    readonly type: "match_pose";
    readonly pose: Pose;
}

export function readPose(value: unknown): Pose | null {
    const isPose =
        Array.isArray(value) &&
        value.length <= MOST_POSE_NUMBERS &&
        value.every((number) => Number.isSafeInteger(number) && Math.abs(number) <= LARGEST_POSE_NUMBER);
    return isPose ? [...(value as number[])] : null;
}

/** What a player does, apart from the ids that say who does it and when. */
export type MatchDeed = WithoutIds<MatchClientMessage> | { type: "press_ready" };

/** Reads what a match message holds besides its ids, or returns null for a type or a field that is wrong. */
export function readMatchDeed(record: Record<string, unknown>): WithoutIds<MatchClientMessage> | null {
    switch (record.type) {
        case "match_move":
            return isRecord(record.move) ? { type: "match_move", move: record.move } : null;
        case "match_rules":
            return isRecord(record.rules) ? { type: "match_rules", rules: record.rules } : null;
        case "match_computer": {
            const { seatIndex } = record;
            const level = record.level === null ? null : MATCH_LEVELS.find((known) => known === record.level);
            const isSeat = typeof seatIndex === "number" && Number.isSafeInteger(seatIndex) && seatIndex >= 0;
            return isSeat && level !== undefined ? { type: "match_computer", seatIndex, level } : null;
        }
        case "match_choice": {
            const { absentSeatId } = record;
            const choice = MATCH_CHOICES.find((known) => known === record.choice);
            return typeof absentSeatId === "string" && choice !== undefined
                ? { type: "match_choice", absentSeatId, choice }
                : null;
        }
        default:
            return null;
    }
}
