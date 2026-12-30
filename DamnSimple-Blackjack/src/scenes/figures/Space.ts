import type { FlatVector } from "../../casino/motion/FlatSurface";

/** A place or a direction in a room, in metres, with the floor at height 0. */
export interface Point {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export const UP: Point = { x: 0, y: 1, z: 0 };

export function lift({ x, z }: FlatVector, y: number): Point {
    return { x, y, z };
}

/** A point, moved along some directions by so much each. */
export function moved(from: Point, ...moves: readonly (readonly [way: Point, distance: number])[]): Point {
    return moves.reduce(
        (sum, [way, distance]) => ({
            x: sum.x + way.x * distance,
            y: sum.y + way.y * distance,
            z: sum.z + way.z * distance,
        }),
        from,
    );
}

export function between(from: Point, to: Point, share: number): Point {
    return moved(from, [from, -share], [to, share]);
}

/** The same for each of several points by name. */
export function betweenAll<T extends Readonly<Record<keyof T, Point>>>(from: T, to: T, share: number): T {
    const names = Object.keys(from) as (keyof T)[];
    return Object.fromEntries(names.map((name) => [name, between(from[name], to[name], share)])) as T;
}

export function distance(from: Point, to: Point): number {
    return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
}

export function dot(a: Point, b: Point): number {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** The unit direction from one point to another, or upwards between two that are the same. */
export function wayTo(from: Point, to: Point): Point {
    const size = distance(from, to);
    return size < 1e-9 ? UP : { x: (to.x - from.x) / size, y: (to.y - from.y) / size, z: (to.z - from.z) / size };
}

/** The part of a direction that is square to another, as a unit direction. */
export function squareTo(way: Point, wanted: Point): Point {
    const aside = moved(wanted, [way, -dot(wanted, way)]);
    if (Math.hypot(aside.x, aside.y, aside.z) > 1e-6) {
        return wayTo({ x: 0, y: 0, z: 0 }, aside);
    }
    return squareTo(way, Math.abs(way.y) < 0.9 ? UP : { x: 1, y: 0, z: 0 });
}

/**
 * Where the elbow or the knee goes between a joint and what the limb reaches for.
 * @param bend The way that it bends, roughly.
 */
export function reach(
    root: Point,
    target: Point,
    upper: number,
    lower: number,
    bend: Point,
): { readonly middle: Point; readonly end: Point } {
    const way = wayTo(root, target);
    const longest = (upper + lower) * 0.999;
    const shortest = Math.abs(upper - lower) * 1.001 + 1e-4;
    const size = Math.min(longest, Math.max(shortest, distance(root, target)));
    const along = (upper * upper - lower * lower + size * size) / (2 * size);
    const out = Math.sqrt(Math.max(0, upper * upper - along * along));
    return { middle: moved(root, [way, along], [squareTo(way, bend), out]), end: moved(root, [way, size]) };
}

/** The direction that is square to two others. Across the right and up, it is ahead. */
export function crossed(a: Point, b: Point): Point {
    return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
