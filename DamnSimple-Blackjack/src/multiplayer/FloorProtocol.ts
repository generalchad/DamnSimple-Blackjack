import type { MatchPhase } from "./MatchProtocol";
import type { TablePhase } from "./Protocol";
import type { SharedBetPhase } from "./SharedBetProtocol";

/** Things a player on the casino floor can express. There is no free text anywhere in the lobby. */
export const FLOOR_EMOTES = ["wave", "cheers", "lucky_star"] as const;
export type FloorEmote = (typeof FLOOR_EMOTES)[number];

/** How often a room sends what changed, and how often a player may say where they are. */
export const FLOOR_TICK_MS = 220;

/** Places cross the wire in tenths of a metre, and headings in this many steps to a full turn. */
const STEPS_PER_METRE = 10;
export const HEADING_STEPS = 256;
/** Far beyond any wall. It only keeps nonsense out; the server also checks that a place is in a room. */
const FARTHEST_STEP = 10_000;
const MAX_STATION_ID_LENGTH = 64;
const MAX_ROOM_NUMBER = 1_000_000;
const MOST_LEVELS = 64;
/** The server does not know the characters. It passes on any name that looks like one of theirs. */
const CHARACTER_ID = /^[a-z][a-z-]{0,23}$/;

/** Where someone stands and which way they face, in wire steps. */
export interface FloorSpot {
    readonly x: number;
    readonly z: number;
    readonly heading: number;
    /** The floor of the building, by its place in `CASINO_LEVELS`. */
    readonly level: number;
}

/** Another player on the floor. Nothing here leads back to their guest id. */
export interface FloorVisitor extends FloorSpot {
    /** Made up when they walked in, and gone when they leave. */
    readonly id: number;
    /** Picks their colour and emblem. The same guest gets the same number on every visit. */
    readonly look: number;
    /** The station they sit at, or null while they are on their feet. */
    readonly stationId: string | null;
    /** Which character they chose to be. Missing while they have not said, and from older servers. */
    readonly character?: string;
    /** Which seat they have at the online table of their station. Missing without one. */
    readonly seatIndex?: number;
}

/** What goes on at one online table on the floor. */
export interface StationActivity {
    readonly stationId: string;
    readonly seatedCount: number;
    readonly maxSeats: number;
    readonly phase: TablePhase | SharedBetPhase | MatchPhase;
}

/** The place of a table: a station on the floor of one lobby room. Each place holds one table at most. */
export interface TablePlace {
    readonly room: number;
    readonly stationId: string;
}

export type StationRefusal =
    /** Every seat is taken. */
    | "full"
    /** The player already has a seat at another table, and it is still theirs. */
    | "seated_elsewhere"
    /** Every table the service may open is full. */
    | "busy";

export type FloorClientMessage =
    | ({ type: "floor_move" } & FloorSpot)
    | { type: "floor_sit"; stationId: string | null }
    | { type: "floor_emote"; emote: FloorEmote }
    | { type: "floor_character"; character: string }
    /** `room` is only needed for a table in another room, as offered by `station_refused`. */
    | { type: "join_station"; stationId: string; room: number | null }
    /** Lets go of the table without giving up the seat, exactly as a closed socket does. */
    | { type: "leave_station" };

/** What changed in a room since the last update. Lists that would be empty are left out. */
export interface FloorUpdate {
    /** Players who walked in, sat down, stood up, rode the elevator or became another character. */
    readonly changed?: readonly FloorVisitor[];
    /** Players who only moved on their floor: id, x, z, heading. */
    readonly moved?: readonly (readonly [number, number, number, number])[];
    readonly left?: readonly number[];
    readonly emotes?: readonly (readonly [number, FloorEmote])[];
    readonly stations?: readonly StationActivity[];
}

export type FloorServerMessage =
    | {
          type: "floor_state";
          /** The guest this socket belongs to, which only they are told. */
          guestId: string;
          room: number;
          /** The player's own id among the visitors. */
          visitorId: number;
          visitors: readonly FloorVisitor[];
          stations: readonly StationActivity[];
          serverNowMs: number;
      }
    | ({ type: "floor_update" } & FloorUpdate)
    /** The lobby has no room for another player. The socket closes, and tables stay open to them. */
    | { type: "floor_full"; serverNowMs: number }
    | {
          type: "station_refused";
          stationId: string;
          reason: StationRefusal;
          message: string;
          /** A table that has a seat for them, or null if there is none. */
          offer: TablePlace | null;
          serverNowMs: number;
      }
    /** The table let the player go. The lobby stays connected. */
    | { type: "station_closed"; code: number; reason: string };

const FLOOR_CLIENT_TYPES = [
    "floor_move",
    "floor_sit",
    "floor_emote",
    "floor_character",
    "join_station",
    "leave_station",
] as const;

export type FloorFieldError = { readonly error: string };

export function isFloorClientType(type: string): type is FloorClientMessage["type"] {
    return (FLOOR_CLIENT_TYPES as readonly string[]).includes(type);
}

export function isFloorClientMessage<T extends { type: string }>(
    message: T | FloorClientMessage,
): message is FloorClientMessage {
    return isFloorClientType(message.type);
}

function isStep(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && Math.abs(value) <= FARTHEST_STEP;
}

function isStationId(value: unknown): value is string {
    return typeof value === "string" && value.length > 0 && value.length <= MAX_STATION_ID_LENGTH;
}

export function isRoomNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_ROOM_NUMBER;
}

/** Reads the fields of an untrusted lobby message. Only known fields are copied, so nothing extra is passed on. */
export function readFloorMessage(
    type: FloorClientMessage["type"],
    record: Record<string, unknown>,
): FloorClientMessage | FloorFieldError {
    switch (type) {
        case "floor_move": {
            // A page from before floors were told apart leaves the level out.
            const { x, z, heading, level = 0 } = record;
            if (!isStep(x) || !isStep(z)) {
                return { error: "x and z must be whole steps on the floor" };
            }
            if (!isStep(heading) || heading < 0 || heading >= HEADING_STEPS) {
                return { error: `heading must be a whole number below ${HEADING_STEPS}` };
            }
            if (!isStep(level) || level < 0 || level >= MOST_LEVELS) {
                return { error: `level must be a whole number below ${MOST_LEVELS}` };
            }
            return { type, x, z, heading, level };
        }
        case "floor_sit": {
            const { stationId } = record;
            return stationId === null || isStationId(stationId)
                ? { type, stationId }
                : { error: "stationId must be a station or null" };
        }
        case "floor_emote": {
            const emote = FLOOR_EMOTES.find((known) => known === record.emote);
            return emote === undefined ? { error: "emote must be a known emote" } : { type, emote };
        }
        case "floor_character": {
            const { character } = record;
            return typeof character === "string" && CHARACTER_ID.test(character)
                ? { type, character }
                : { error: "character must be the name of a character" };
        }
        case "join_station": {
            const { stationId, room } = record;
            if (!isStationId(stationId)) {
                return { error: "stationId must be a station" };
            }
            return room === null || isRoomNumber(room)
                ? { type, stationId, room }
                : { error: "room must be a room number or null" };
        }
        case "leave_station":
            return { type };
    }
}

/** Turns a place on the floor, in metres and radians, into wire steps. */
export function toFloorSpot({ x, z }: { x: number; z: number }, heading: number, level: number): FloorSpot {
    const step = Math.round((heading / (2 * Math.PI)) * HEADING_STEPS) % HEADING_STEPS;
    return {
        // Adding zero turns -0 into 0, which would otherwise look like a change of place.
        x: Math.round(x * STEPS_PER_METRE) + 0,
        z: Math.round(z * STEPS_PER_METRE) + 0,
        heading: ((step + HEADING_STEPS) % HEADING_STEPS) + 0,
        level,
    };
}

/** The point on the floor, in metres, that a spot stands for. */
export function floorPointOf({ x, z }: FloorSpot): { x: number; z: number } {
    return { x: x / STEPS_PER_METRE, z: z / STEPS_PER_METRE };
}

/** The way that somebody at a spot faces, in radians. */
export function headingOfSpot({ heading }: FloorSpot): number {
    return (heading / HEADING_STEPS) * 2 * Math.PI;
}

export function isSameSpot(a: FloorSpot, b: FloorSpot): boolean {
    return a.x === b.x && a.z === b.z && a.heading === b.heading && a.level === b.level;
}
