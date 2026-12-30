import type { FlatVector } from "../../casino/motion/FlatSurface";

/** The outside of a table as people on their feet meet it: half its length, along X, and half its width, in metres. */
export interface TableEdge {
    readonly halfLength: number;
    readonly halfWidth: number;
}

/** How near to a table somebody stands, and how far from it they may walk while they play at it. */
export const NEAREST_FEET = 0.22;
export const FARTHEST_FEET = 1.35;
/** Shorter than the way through any corner, so that no step cuts one off. */
const LONGEST_STEP = 0.05;
/** At a corner people go round in a curve, so less than the nearest distance is free on each side of it. */
const CORNER_SHARE = 0.7;

function sizeOf({ x, z }: FlatVector): number {
    return Math.hypot(x, z);
}

/** How far a place is from the table, and the unit direction straight away from it. Below 0 for a place on the table. */
export function awayFrom({ halfLength, halfWidth }: TableEdge, { x, z }: FlatVector): FlatVector & { gap: number } {
    const [overX, overZ] = [Math.abs(x) - halfLength, Math.abs(z) - halfWidth];
    const [signX, signZ] = [x < 0 ? -1 : 1, z < 0 ? -1 : 1];
    if (overX <= 0 || overZ <= 0) {
        return overX > overZ ? { x: signX, z: 0, gap: overX } : { x: 0, z: signZ, gap: overZ };
    }
    const gap = Math.hypot(overX, overZ);
    return { x: (signX * overX) / gap, z: (signZ * overZ) / gap, gap };
}

/** The nearest place where somebody can stand, up to some distance from the table. */
export function standNear(
    edge: TableEdge,
    place: FlatVector,
    farthest = FARTHEST_FEET,
    nearest = NEAREST_FEET,
): FlatVector {
    const { x, z, gap } = awayFrom(edge, place);
    const move = Math.min(Math.max(gap, nearest), farthest) - gap;
    return move === 0 ? place : { x: place.x + x * move, z: place.z + z * move };
}

/** Walks from one place by an offset, and slides along the table where that is in the way. */
export function walkBy(edge: TableEdge, from: FlatVector, offset: FlatVector): FlatVector {
    const steps = Math.max(1, Math.ceil(sizeOf(offset) / LONGEST_STEP));
    let place = from;
    for (let step = 0; step < steps; step++) {
        place = standNear(edge, { x: place.x + offset.x / steps, z: place.z + offset.z / steps });
    }
    return place;
}

/** Walks round the table without coming nearer to it. Above 0 goes to the right of somebody who faces the table. */
export function walkRound(edge: TableEdge, from: FlatVector, distance: number): FlatVector {
    const { gap } = awayFrom(edge, from);
    const steps = Math.max(1, Math.ceil(Math.abs(distance) / LONGEST_STEP));
    let place = from;
    for (let step = 0; step < steps; step++) {
        const out = awayFrom(edge, place);
        const next = { x: place.x - (out.z * distance) / steps, z: place.z + (out.x * distance) / steps };
        const off = awayFrom(edge, next);
        place = { x: next.x + off.x * (gap - off.gap), z: next.z + off.z * (gap - off.gap) };
    }
    return place;
}

/** Whether the straight way between two places crosses the table. */
function isTableBetween({ halfLength, halfWidth }: TableEdge, from: FlatVector, to: FlatVector): boolean {
    const room = NEAREST_FEET * CORNER_SHARE - 1e-6;
    let [enter, leave] = [0, 1];
    for (const [start, end, half] of [
        [from.x, to.x, halfLength + room],
        [from.z, to.z, halfWidth + room],
    ]) {
        const way = end - start;
        if (Math.abs(way) < 1e-9) {
            if (Math.abs(start) >= half) {
                return false;
            }
            continue;
        }
        const [one, other] = [(-half - start) / way, (half - start) / way];
        enter = Math.max(enter, Math.min(one, other));
        leave = Math.min(leave, Math.max(one, other));
    }
    return enter < leave;
}

function lengthOf(route: readonly FlatVector[]): number {
    return route.slice(1).reduce((sum, { x, z }, index) => sum + Math.hypot(x - route[index].x, z - route[index].z), 0);
}

/** The shortest way round the table, as the places to walk to one after another. The last one is the goal. */
export function routeRound(edge: TableEdge, from: FlatVector, to: FlatVector): readonly FlatVector[] {
    const goal = standNear(edge, to);
    if (!isTableBetween(edge, from, goal)) {
        return [goal];
    }
    const [x, z] = [edge.halfLength + NEAREST_FEET, edge.halfWidth + NEAREST_FEET];
    const corners = [
        { x, z },
        { x: -x, z },
        { x: -x, z: -z },
        { x, z: -z },
    ];
    const routes = corners.flatMap((first, start) =>
        isTableBetween(edge, from, first)
            ? []
            : [1, -1].map((turn) => {
                  const route = [from];
                  for (let step = 0; step < corners.length; step++) {
                      const corner = corners[(start + turn * step + corners.length) % corners.length];
                      route.push(corner);
                      if (!isTableBetween(edge, corner, goal)) {
                          break;
                      }
                  }
                  return [...route, goal];
              }),
    );
    routes.sort((one, other) => lengthOf(one) - lengthOf(other));
    return routes[0]?.slice(1) ?? [goal];
}
