import { clearanceFrom, distanceBetween, FloorPoint } from "./FloorGeometry";
import { FloorLayout, PLAYER_RADIUS } from "./FloorLayout";
import { canStandAt, clampToFloor } from "./FloorMovement";

/** How far apart the spots are that a route is first planned over. */
const SPACING = 0.2;
/** The cost of a step to the next spot, straight and diagonal, in whole numbers close to 1 : √2. */
const STRAIGHT_COST = 5;
const DIAGONAL_COST = 7;
/** How far from a player to look for a spot to start or finish on, in spots each way. */
const JOIN_REACH = 2;
/** The shortest stride when checking a straight line, taken where it runs along a wall. */
const MIN_STRIDE = 0.05;
/** How far a line may cut into the edge of an obstacle. The walk slides past that without slowing. */
const GRAZE = 0.01;

const NEIGHBOURS = [
    { column: 1, row: 0, cost: STRAIGHT_COST },
    { column: -1, row: 0, cost: STRAIGHT_COST },
    { column: 0, row: 1, cost: STRAIGHT_COST },
    { column: 0, row: -1, cost: STRAIGHT_COST },
    { column: 1, row: 1, cost: DIAGONAL_COST },
    { column: 1, row: -1, cost: DIAGONAL_COST },
    { column: -1, row: 1, cost: DIAGONAL_COST },
    { column: -1, row: -1, cost: DIAGONAL_COST },
];

/** The spots a player can stand on, as a grid over the whole floor. */
interface FloorGrid {
    readonly minX: number;
    readonly minZ: number;
    readonly columns: number;
    readonly rows: number;
    /** 1 where a player can stand, by `row * columns + column`. */
    readonly open: Uint8Array;
}

/** Kept because checking every spot takes far longer than finding a route, and a layout never changes. */
const grids = new WeakMap<FloorLayout, FloorGrid>();

function gridOf(layout: FloorLayout): FloorGrid {
    const known = grids.get(layout);
    if (known !== undefined) {
        return known;
    }
    const bounds = layout.rooms.map(({ outline }) => outline.bounds);
    const minX = Math.min(...bounds.map((rect) => rect.minX));
    const minZ = Math.min(...bounds.map((rect) => rect.minZ));
    const columns = Math.round((Math.max(...bounds.map((rect) => rect.maxX)) - minX) / SPACING) + 1;
    const rows = Math.round((Math.max(...bounds.map((rect) => rect.maxZ)) - minZ) / SPACING) + 1;
    const grid: FloorGrid = { minX, minZ, columns, rows, open: new Uint8Array(columns * rows) };
    for (let index = 0; index < grid.open.length; index++) {
        grid.open[index] = canStandAt(layout, pointAt(grid, index)) ? 1 : 0;
    }
    grids.set(layout, grid);
    return grid;
}

/** Maps where a player can stand, ready for `findRoute`. It takes some 25 times as long as a route. */
export function mapFloor(layout: FloorLayout): void {
    gridOf(layout);
}

function pointAt({ minX, minZ, columns }: FloorGrid, index: number): FloorPoint {
    return { x: minX + (index % columns) * SPACING, z: minZ + Math.floor(index / columns) * SPACING };
}

function isOpen({ columns, rows, open }: FloorGrid, column: number, row: number): boolean {
    return column >= 0 && column < columns && row >= 0 && row < rows && open[row * columns + column] === 1;
}

/** Whether a player can walk straight from one place to another without sliding along anything. */
export function canWalkStraight(layout: FloorLayout, from: FloorPoint, to: FloorPoint): boolean {
    const length = distanceBetween(from, to);
    for (let along = 0; along < length;) {
        const share = along / length;
        const point = { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
        let room = Number.POSITIVE_INFINITY;
        for (const obstacle of layout.obstacles) {
            room = Math.min(room, clearanceFrom(point, obstacle).distance - PLAYER_RADIUS);
        }
        if (room < -GRAZE) {
            return false;
        }
        // Nothing is nearer than `room`, so nothing can be in the way for that far.
        along += Math.max(room, MIN_STRIDE);
    }
    return true;
}

/** The open spots near a place that a player there can walk straight to. */
function spotsNear(layout: FloorLayout, grid: FloorGrid, place: FloorPoint): number[] {
    const middleColumn = Math.round((place.x - grid.minX) / SPACING);
    const middleRow = Math.round((place.z - grid.minZ) / SPACING);
    const spots: number[] = [];
    for (let row = middleRow - JOIN_REACH; row <= middleRow + JOIN_REACH; row++) {
        for (let column = middleColumn - JOIN_REACH; column <= middleColumn + JOIN_REACH; column++) {
            const index = row * grid.columns + column;
            if (isOpen(grid, column, row) && canWalkStraight(layout, place, pointAt(grid, index))) {
                spots.push(index);
            }
        }
    }
    return spots;
}

function costBetween(a: FloorPoint, b: FloorPoint): number {
    return Math.round((distanceBetween(a, b) / SPACING) * STRAIGHT_COST);
}

/** The cheapest chain of spots from one place to another, or null if they are not joined. */
function findSpots(layout: FloorLayout, from: FloorPoint, to: FloorPoint): FloorPoint[] | null {
    const grid = gridOf(layout);
    const cost = new Int32Array(grid.open.length).fill(-1);
    const next = new Int32Array(grid.open.length).fill(-1);
    /** Spots waiting to be looked at, by cost. Costs are small whole numbers, so this needs no sorting. */
    const waiting: number[][] = [];
    const reach = (index: number, newCost: number, via: number): void => {
        if (cost[index] === -1 || newCost < cost[index]) {
            cost[index] = newCost;
            next[index] = via;
            (waiting[newCost] ??= []).push(index);
        }
    };

    // Search back from the target, so that following `next` from the start gives the route in order.
    for (const spot of spotsNear(layout, grid, to)) {
        reach(spot, costBetween(pointAt(grid, spot), to), -1);
    }
    const starts = new Map(
        spotsNear(layout, grid, from).map((spot) => [spot, costBetween(from, pointAt(grid, spot))] as const),
    );
    let best = -1;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let current = 0; current < waiting.length && current < bestCost; current++) {
        for (const index of waiting[current] ?? []) {
            if (cost[index] !== current) {
                continue;
            }
            const startCost = starts.get(index);
            if (startCost !== undefined && current + startCost < bestCost) {
                best = index;
                bestCost = current + startCost;
            }
            const column = index % grid.columns;
            const row = Math.floor(index / grid.columns);
            for (const step of NEIGHBOURS) {
                // A diagonal step must not cut a corner, so both spots beside it must be open too.
                if (
                    isOpen(grid, column + step.column, row + step.row) &&
                    isOpen(grid, column + step.column, row) &&
                    isOpen(grid, column, row + step.row)
                ) {
                    reach(index + step.row * grid.columns + step.column, current + step.cost, index);
                }
            }
        }
    }

    if (best === -1) {
        return null;
    }
    const spots: FloorPoint[] = [];
    for (let index = best; index !== -1; index = next[index]) {
        spots.push(pointAt(grid, index));
    }
    return spots;
}

export interface OpenSpot {
    readonly point: FloorPoint;
    readonly isReached: boolean;
}

/** Everywhere a player can stand, in steps of `SPACING`, and whether they can walk there from one place. */
export function spotsReachedFrom(layout: FloorLayout, from: FloorPoint): OpenSpot[] {
    const grid = gridOf(layout);
    const reached = new Set(spotsNear(layout, grid, from));
    // A set also visits what is added to it on the way.
    for (const index of reached) {
        const column = index % grid.columns;
        const row = Math.floor(index / grid.columns);
        for (const step of NEIGHBOURS) {
            // A diagonal step needs both spots beside it, so the straight ones alone lead everywhere.
            if (step.cost === STRAIGHT_COST && isOpen(grid, column + step.column, row + step.row)) {
                reached.add(index + step.row * grid.columns + step.column);
            }
        }
    }
    return Array.from(grid.open.keys())
        .filter((index) => grid.open[index] === 1)
        .map((index) => ({ point: pointAt(grid, index), isReached: reached.has(index) }));
}

/** Leaves out every point that a player can reach the next one without. */
function straighten(layout: FloorLayout, from: FloorPoint, points: readonly FloorPoint[]): FloorPoint[] {
    const kept: FloorPoint[] = [];
    let corner = from;
    for (let i = 0; i < points.length - 1; i++) {
        if (!canWalkStraight(layout, corner, points[i + 1])) {
            corner = points[i];
            kept.push(corner);
        }
    }
    return [...kept, points[points.length - 1]];
}

/**
 * The places to walk to, one after another with `walkToward`, to get from where a player stands to
 * where they clicked. The last is the target, or the nearest place to stand. Empty if there is no way.
 * Call `mapFloor` first, or the first route that needs the map waits for it.
 */
export function findRoute(layout: FloorLayout, from: FloorPoint, target: FloorPoint): FloorPoint[] {
    const end = clampToFloor(layout, target);
    if (canWalkStraight(layout, from, end)) {
        return [end];
    }
    const spots = findSpots(layout, from, end);
    return spots === null ? [] : straighten(layout, from, [...spots, end]);
}
