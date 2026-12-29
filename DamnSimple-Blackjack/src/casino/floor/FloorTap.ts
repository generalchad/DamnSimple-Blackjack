import { clearanceFrom, FloorPoint, headingVector, Obstacle } from "./FloorGeometry";
import { DIVIDER_RADIUS, FloorLayout, FloorStation, WALL_RADIUS } from "./FloorLayout";
import { outlineContains } from "./FloorOutline";
import {
    DIVIDER_HEIGHT,
    DOOR_SIGN,
    doorwaySides,
    isOutdoors,
    signHeights,
    signOffset,
    stationHeight,
} from "./FloorSurfaces";
import { thickened } from "./FloorPath";
import { Destination } from "./FloorWalker";

/** How far past a doorway a tap on its sign takes the player. */
const THROUGH_DOORWAY = 1.3;
/** How far back from a wall a tap on it takes the player, so that they can still see the room. */
const WALL_VIEWING_DISTANCE = 1.2;
/** The shortest stride along a line of sight, in metres over the floor, and where it ends. */
const MIN_STRIDE = 0.02;
const MAX_SIGHT = 60;

/** Where a player's eyes are and which way they look, with the lens they see through. */
export interface Eyes {
    readonly position: FloorPoint;
    readonly height: number;
    readonly heading: number;
    /** How far down they look, in radians. */
    readonly pitch: number;
    /** The angle from the bottom of the view to the top. */
    readonly fieldOfView: number;
    /** The view's width as a share of its height. */
    readonly aspect: number;
}

interface Solid {
    readonly shape: Obstacle;
    readonly bottom: number;
    readonly top: number;
    /** Where a tap on it takes the player, or null to stop short of it. */
    readonly leadsTo: Destination | null;
    /** The table or cabinet that it is, if it is one. */
    readonly station?: FloorStation;
}

/** What a line of sight ends on. */
export interface Seen {
    readonly point: FloorPoint;
    readonly height: number;
    /** The table or cabinet there, if it is one. */
    readonly station: FloorStation | null;
    /** Where a tap there takes the player. */
    readonly destination: Destination;
}

interface Sight {
    /** Along the floor, one metre long. */
    readonly along: FloorPoint;
    /** Metres risen for each metre along the floor. */
    readonly rise: number;
}

/** The line of sight through a point on the view, from -1 at the left and bottom to 1 at the right and top. */
function sightThrough({ heading, pitch, fieldOfView, aspect }: Eyes, x: number, y: number): Sight {
    const reach = Math.tan(fieldOfView / 2);
    const ahead = headingVector(heading);
    const forward = Math.cos(pitch) + y * reach * Math.sin(pitch);
    const right = x * reach * aspect;
    const up = y * reach * Math.cos(pitch) - Math.sin(pitch);
    const length = Math.max(Math.hypot(forward, right), 1e-6);
    return {
        along: { x: (ahead.x * forward + ahead.z * right) / length, z: (ahead.z * forward - ahead.x * right) / length },
        rise: up / length,
    };
}

/** Everything a line of sight can end on before it reaches the carpet. */
function solidsOf(layout: FloorLayout, { along }: Sight): Solid[] {
    const signs = doorwaySides(layout)
        .filter(({ facing }) => facing.x * along.x + facing.z * along.z < 0)
        .map(({ doorway, facing, path, room, leadsTo }): Solid => {
            const { centre } = doorway;
            const half = Math.max(doorway.width, DOOR_SIGN.width) / 2;
            const [halfX, halfZ] = [-facing.z * half, facing.x * half];
            return {
                shape: {
                    kind: "capsule",
                    from: { x: centre.x - halfX, z: centre.z - halfZ },
                    to: { x: centre.x + halfX, z: centre.z + halfZ },
                    radius: signOffset(path) + DOOR_SIGN.depth,
                },
                bottom: doorway.height,
                // Between two outdoor rooms the sign stands on its posts, with only sky above it.
                top:
                    isOutdoors(room) && isOutdoors(leadsTo)
                        ? signHeights(doorway).top
                        : Math.max(room.height, leadsTo.height),
                leadsTo: {
                    point: { x: centre.x - facing.x * THROUGH_DOORWAY, z: centre.z - facing.z * THROUGH_DOORWAY },
                    heading: Math.atan2(-facing.x, -facing.z),
                },
            };
        });
    return [
        ...signs,
        ...layout.stations.map((station) => ({
            shape: station.footprint,
            bottom: 0,
            top: stationHeight(
                station,
                layout.rooms.find(({ id }) => id === station.roomId)!,
            ),
            leadsTo: { point: station.approach, heading: station.heading },
            station,
        })),
        ...layout.nooks.flatMap(({ dividers }) =>
            dividers.map((path) => ({
                shape: thickened(path, DIVIDER_RADIUS),
                bottom: 0,
                top: DIVIDER_HEIGHT,
                leadsTo: null,
            })),
        ),
        ...layout.rooms.flatMap(({ walls, height }) =>
            walls.map((path) => ({
                shape: thickened(path, WALL_RADIUS),
                bottom: 0,
                top: height,
                leadsTo: null,
            })),
        ),
    ];
}

/**
 * Where a tap on the view takes the player: up to a table or cabinet, through the doorway under a sign, to the
 * front of a wall, or to the spot on the carpet. Null for the ceiling. `x` and `y` run from -1 at the left and
 * bottom to 1 at the right and top.
 */
export function destinationOfTap(layout: FloorLayout, eyes: Eyes, x: number, y: number): Destination | null {
    return seenThrough(layout, eyes, x, y)?.destination ?? null;
}

/** The first thing in sight at a point on the view, or null for the ceiling and the sky. */
export function seenThrough(layout: FloorLayout, eyes: Eyes, x: number, y: number): Seen | null {
    const sight = sightThrough(eyes, x, y);
    const solids = solidsOf(layout, sight);
    const toFloor = distanceToHeight(eyes, sight, 0);
    const end = Math.min(toFloor, MAX_SIGHT);
    for (let distance = 0; distance < end;) {
        const point = pointAlong(eyes, sight, distance);
        const height = eyes.height + sight.rise * distance;
        // The map editor also looks down from above the ceilings, which it hides then.
        if (sight.rise > 0 && isOverCeiling(layout, point, height)) {
            return null;
        }
        let nearest = Number.POSITIVE_INFINITY;
        for (const { shape, bottom, top, leadsTo, station = null } of solids) {
            const { distance: gap, outX, outZ } = clearanceFrom(point, shape);
            if (gap <= 0 && height >= bottom && height <= top) {
                const inFront = {
                    x: point.x + outX * WALL_VIEWING_DISTANCE,
                    z: point.z + outZ * WALL_VIEWING_DISTANCE,
                };
                return { point, height, station, destination: leadsTo ?? { point: inFront } };
            }
            // Over or under it, the line of sight may still sink or climb into it.
            nearest = Math.min(nearest, Math.max(gap, 0));
        }
        distance += Math.max(nearest, MIN_STRIDE);
    }
    if (end !== toFloor) {
        return null;
    }
    const point = pointAlong(eyes, sight, toFloor);
    return { point, height: 0, station: null, destination: { point } };
}

function isOverCeiling({ rooms }: FloorLayout, point: FloorPoint, height: number): boolean {
    return rooms.some((room) => !isOutdoors(room) && height > room.height && outlineContains(room.outline, point));
}

/** The place at some height that a point on the view looks at, through anything in the way. Null if it never gets there. */
export function pointAtHeight(eyes: Eyes, x: number, y: number, height: number): FloorPoint | null {
    const sight = sightThrough(eyes, x, y);
    const distance = distanceToHeight(eyes, sight, height);
    return distance <= MAX_SIGHT ? pointAlong(eyes, sight, distance) : null;
}

/** How far along the floor a line of sight gets to a height ahead, or infinity if it never does. */
function distanceToHeight({ height: eyeHeight }: Eyes, { rise }: Sight, height: number): number {
    const distance = (height - eyeHeight) / rise;
    return distance > 0 ? distance : Number.POSITIVE_INFINITY;
}

function pointAlong({ position }: Eyes, { along }: Sight, distance: number): FloorPoint {
    return { x: position.x + along.x * distance, z: position.z + along.z * distance };
}
