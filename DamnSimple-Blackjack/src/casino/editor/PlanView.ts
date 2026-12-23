import { clamp, FloorPoint, FloorRect } from "../floor/FloorGeometry";

/** A point on the screen, in pixels from the top left corner of the plan. */
export interface ScreenPoint {
    readonly left: number;
    readonly top: number;
}

export interface ScreenSize {
    readonly width: number;
    readonly height: number;
}

/** Pixels for each metre. */
const FARTHEST = 4;
const NEAREST = 200;
/** The share of the plan that the casino fills when all of it shows. */
const FILL = 0.92;

/** The part of the map that a plan shows. North, +Z, is up. */
export interface PlanView {
    /** The point of the map in the middle of the plan. */
    readonly centre: FloorPoint;
    /** Pixels for each metre. */
    readonly scale: number;
}

export function viewOfAll({ minX, maxX, minZ, maxZ }: FloorRect, { width, height }: ScreenSize): PlanView {
    const scale = Math.min(width / Math.max(maxX - minX, 1), height / Math.max(maxZ - minZ, 1)) * FILL;
    return { centre: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }, scale: clamp(scale, FARTHEST, NEAREST) };
}

export function toMap({ centre, scale }: PlanView, { width, height }: ScreenSize, point: ScreenPoint): FloorPoint {
    return { x: centre.x + (point.left - width / 2) / scale, z: centre.z - (point.top - height / 2) / scale };
}

/** Moves the map along with a drag. */
export function panned({ centre, scale }: PlanView, right: number, down: number): PlanView {
    return { centre: { x: centre.x - right / scale, z: centre.z + down / scale }, scale };
}

/** Zooms in by a factor, or out if it is below 1, while the map under one point of the screen stays where it is. */
export function zoomed(view: PlanView, size: ScreenSize, factor: number, around: ScreenPoint): PlanView {
    const scale = clamp(view.scale * factor, FARTHEST, NEAREST);
    const fixed = toMap(view, size, around);
    const now = toMap({ ...view, scale }, size, around);
    return { centre: { x: view.centre.x + fixed.x - now.x, z: view.centre.z + fixed.z - now.z }, scale };
}
