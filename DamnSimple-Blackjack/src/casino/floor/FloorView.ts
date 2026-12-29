import { ENCLOSURE_HEIGHTS } from "./CasinoMap";
import { FloorPoint, headingVector } from "./FloorGeometry";
import { FloorLayout, FloorStation, WALL_RADIUS } from "./FloorLayout";
import { ceilingOver, DOOR_SIGN, doorwaySides } from "./FloorSurfaces";
import { placeOfNook, placeOfSign, placeOfStation, reachOf, Sight, sightFrom } from "./RoomSight";
import { STATION_KINDS, StationKindId, StationModel } from "./StationKinds";

/** How tall a player's view is, in radians, and how far they see, in metres: down the longest hall and its lanes. */
export const FIELD_OF_VIEW = 1;
export const VIEW_DISTANCE = 64;
/** The widest screen to allow for: a phone held sideways. */
const WIDEST_ASPECT = 2.2;

/**
 * The most things to draw at once, one draw call each. A phone has to keep up. Nobody has timed it on one yet.
 * The elevator, which every map must have, takes five of them.
 */
export const MOST_DRAWN = 135;

/**
 * How many things the renderer draws for each part of the floor that is in view. These are the most that
 * any such part takes. The browser tests check that the total is never below what is really drawn.
 */
const DRAWN = {
    room: 6,
    /** Its carpet, ceiling, the edge round that, in two pieces, its dividers and their rails. */
    nook: 6,
    /** The board of the sign over one side of a doorway, and what is written on it. */
    sign: 2,
    /** Door frames, stools, lamps, shadows and the sky, which each draw once for the whole floor. */
    shared: 15,
    /** What hangs its lamps lower than the ceiling of a tall room, once for the whole floor. */
    hangers: 1,
    /** Two doors, the dial, its needle and the buttons, at the entrance only. */
    elevator: 5,
};
/** The same for each kind of station. All of one kind draw together, so more of them cost next to nothing. */
const DRAWN_FOR_MODEL: Readonly<Record<StationModel["type"], number>> = {
    "concierge-desk": 6,
    "blackjack-table": 6,
    "round-ended-table": 6,
    "slot-machine": 3,
    "pool-table": 8,
    dartboard: 5,
    "board-table": 5,
    "cue-table": 7,
    "painted-board": 1,
    "floor-game": 5,
};
/** The table under a painted board, which draws once for all of one size. */
const DRAWN_FOR_BASE = 2;

/** Something that is drawn whenever any of the ball round it is in view. That is how the renderer decides too. */
interface DrawnPart {
    readonly centre: FloorPoint;
    readonly radius: number;
    readonly count: number;
}

/** @param margin How far the part reaches past the points. */
function partRound(
    points: readonly FloorPoint[],
    margin: number,
    count: number,
    height = ENCLOSURE_HEIGHTS.walls,
): DrawnPart {
    const [xs, zs] = [points.map(({ x }) => x), points.map(({ z }) => z)];
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    return {
        centre: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 },
        radius: Math.hypot(maxX - minX + margin * 2, maxZ - minZ + margin * 2, height) / 2,
        count,
    };
}

type DrawnCount = (kind: StationKindId) => number;

/** What the renderer looks at from a place: everything in the rooms that can be seen from there. */
function partsSeenFrom(layout: FloorLayout, sight: Sight): DrawnPart[] {
    const rooms = layout.rooms.filter(({ id }) => sight.rooms.has(id));
    const nooks = layout.nooks.filter((nook) => sight.sees(placeOfNook(nook)));
    const signs = doorwaySides(layout).filter((side) => sight.sees(placeOfSign(side)));
    // Every table of one kind draws together, even those that nobody can see.
    const together = (isAlike: (one: FloorStation, other: FloorStation) => boolean, count: DrawnCount): DrawnPart[] => {
        const seen = layout.stations.filter((station) => sight.sees(placeOfStation(station)));
        return seen
            .filter((station, index) => seen.findIndex((other) => isAlike(station, other)) === index)
            .map((station) => {
                const alike = layout.stations.filter((other) => isAlike(station, other));
                const centres = alike.map(({ centre }) => centre);
                return partRound(centres, reachOf(station.kind), count(station.kind));
            });
    };
    const isPainted = ({ kind }: FloorStation): boolean => STATION_KINDS[kind].model.type === "painted-board";
    return [
        ...rooms.map(({ outline: { bounds }, height }) =>
            partRound(
                [
                    { x: bounds.minX, z: bounds.minZ },
                    { x: bounds.maxX, z: bounds.maxZ },
                ],
                WALL_RADIUS,
                DRAWN.room,
                height,
            ),
        ),
        ...nooks.map(({ outline: { bounds } }) =>
            partRound(
                [
                    { x: bounds.minX, z: bounds.minZ },
                    { x: bounds.maxX, z: bounds.maxZ },
                ],
                WALL_RADIUS,
                DRAWN.nook,
            ),
        ),
        ...signs.map(({ doorway }) => partRound([doorway.centre], DOOR_SIGN.width / 2, DRAWN.sign)),
        // The open doors reach a whole doorway to each side.
        ...layout.doorways
            .filter(({ roomIds }) => roomIds.includes("entrance"))
            .map(({ centre, width }) => partRound([centre], width, DRAWN.elevator)),
        ...together(
            (one, other) => one.kind === other.kind,
            (kind) => DRAWN_FOR_MODEL[STATION_KINDS[kind].model.type],
        ),
        ...together(
            (one, other) => isPainted(one) && isPainted(other) && reachOf(one.kind) === reachOf(other.kind),
            () => DRAWN_FOR_BASE,
        ),
    ];
}

/** Whether any of a part may be in view. Tables hide nothing, because the renderer draws what is behind them too. */
function isInView({ centre, radius }: DrawnPart, eye: FloorPoint, heading: number): boolean {
    const halfWidth = Math.atan(Math.tan(FIELD_OF_VIEW / 2) * WIDEST_ASPECT);
    const isPast = (turn: number, limit: number): boolean => {
        const direction = headingVector(heading + turn);
        return (centre.x - eye.x) * direction.x + (centre.z - eye.z) * direction.z - radius > limit;
    };
    // Out of view is wholly behind the player, past one side of the view, or too far away.
    return !(
        isPast(Math.PI, 0) ||
        isPast(halfWidth + Math.PI / 2, 0) ||
        isPast(-halfWidth - Math.PI / 2, 0) ||
        isPast(0, VIEW_DISTANCE)
    );
}

/** Whether a lamp hangs from a ceiling that is higher than usual. */
function hasHangers(layout: FloorLayout): boolean {
    return layout.stations.some((station) => (ceilingOver(layout, station) ?? 0) > ENCLOSURE_HEIGHTS.walls);
}

/** About how many things are drawn for a player who looks one way from a place, and never fewer than really are. */
export function drawnInView(layout: FloorLayout, eye: FloorPoint, heading: number): number {
    return countInView(layout, partsSeenFrom(layout, sightFrom(layout, eye)), eye, heading);
}

function countInView(layout: FloorLayout, parts: readonly DrawnPart[], eye: FloorPoint, heading: number): number {
    return parts
        .filter((part) => isInView(part, eye, heading))
        .reduce((sum, { count }) => sum + count, DRAWN.shared + (hasHangers(layout) ? DRAWN.hangers : 0));
}

export interface BusiestView {
    readonly place: FloorPoint;
    readonly drawn: number;
}

/** The place among some, and the way to look from it, with the most to draw. */
export function busiestView(layout: FloorLayout, places: readonly FloorPoint[]): BusiestView | null {
    let busiest: BusiestView | null = null;
    for (const place of places) {
        const parts = partsSeenFrom(layout, sightFrom(layout, place));
        for (let turn = 0; turn < 16; turn++) {
            const drawn = countInView(layout, parts, place, (turn * Math.PI) / 8);
            if (busiest === null || drawn > busiest.drawn) {
                busiest = { place, drawn };
            }
        }
    }
    return busiest;
}
