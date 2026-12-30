import type { FloorPoint } from "./FloorGeometry";
import { WALL_RADIUS } from "./FloorLayout";
import type { DoorwaySide } from "./FloorSurfaces";
import { Eyes, sightThrough } from "./FloorTap";
import type { Destination } from "./FloorWalker";

/** The two brass corners beside the doors of the car, which stand across the corners of the room. */
export const CAR_CORNER = { width: 0.46, gap: 0.02 };
/** The part of the right one with the buttons, in metres. `buttons` is how far they are to the right of its middle. */
export const CAR_PANEL = { width: 0.42, bottom: 0.72, top: 1.98, buttons: -0.12, buttonRadius: 0.034 };
/** How far the panel is in front of its corner, and the face of a button in front of the panel. */
export const PANEL_OUT = 0.006;
export const BUTTON_OUT = 0.022;
/** The middle of the rows of buttons, and how far apart they are at most and all together. */
const ROWS = { middle: 1.26, apart: 0.125, together: 0.78 };
/** Where a rider stands to press a button, and to see them all. */
const TO_PRESS = 0.44;
const TO_SEE = 0.78;
/** How far to the left of the button they stand, so that it is in front of their right shoulder. */
const SHOULDER_ASIDE = 0.1;
/** The head goes this share of the way down to a button, and the eyes the rest. */
const NOD = 0.75;
/** A little beside the panel still counts. */
const SLIP = 0.04;

/** A flat thing that stands upright in the car, and the ways out of it and to its right for somebody who faces it. */
export interface CarCorner {
    readonly centre: FloorPoint;
    readonly facing: FloorPoint;
    readonly right: FloorPoint;
}

/** What somebody points at on the panel. */
export interface PanelTouch {
    /** How far away it is along the floor, in metres. */
    readonly distance: number;
    /** The floor whose row it is, counted from 0, or null between the rows. */
    readonly floor: number | null;
}

/** The corners to the left and the right of the doors, for somebody in the car who faces them. */
export function carCorners({ doorway: { centre }, facing, room }: DoorwaySide): readonly [CarCorner, CarCorner] {
    const right = { x: -facing.z, z: facing.x };
    const { minX, maxX, minZ, maxZ } = room.outline.bounds;
    const reach = (way: FloorPoint): number =>
        Math.max(way.x * (minX - centre.x), way.x * (maxX - centre.x)) +
        Math.max(way.z * (minZ - centre.z), way.z * (maxZ - centre.z));
    const half = (CAR_CORNER.width * Math.SQRT1_2) / 2;
    const corner = (side: 1 | -1): CarCorner => {
        const outward = { x: right.x * side, z: right.z * side };
        const along = reach(outward) - WALL_RADIUS - half;
        const out = WALL_RADIUS + half + CAR_CORNER.gap;
        const faces = {
            x: (facing.x - outward.x) * Math.SQRT1_2,
            z: (facing.z - outward.z) * Math.SQRT1_2,
        };
        return {
            centre: {
                x: centre.x + outward.x * along + facing.x * out,
                z: centre.z + outward.z * along + facing.z * out,
            },
            facing: faces,
            right: { x: -faces.z, z: faces.x },
        };
    };
    return [corner(-1), corner(1)];
}

/** How high the button of each floor is, the lowest floor first. */
export function buttonHeights(count: number): number[] {
    const apart = rowsApart(count);
    return Array.from({ length: count }, (_, floor) => ROWS.middle + (floor - (count - 1) / 2) * apart);
}

export function rowsApart(count: number): number {
    return Math.min(ROWS.apart, ROWS.together / count);
}

/** Where a finger touches a floor's button, in metres, or this far in front of it. */
export function pressPoint({ centre, facing, right }: CarCorner, count: number, floor: number, before = 0) {
    const out = PANEL_OUT + BUTTON_OUT + before;
    return {
        x: centre.x + right.x * CAR_PANEL.buttons + facing.x * out,
        y: buttonHeights(count)[floor],
        z: centre.z + right.z * CAR_PANEL.buttons + facing.z * out,
    };
}

function standBefore(
    { centre, facing, right }: CarCorner,
    away: number,
    aside: number,
    pitch: number,
): Required<Omit<Destination, "isFacingFirst">> {
    return {
        point: {
            x: centre.x + facing.x * away + right.x * aside,
            z: centre.z + facing.z * away + right.z * aside,
        },
        heading: Math.atan2(-facing.x, -facing.z),
        pitch,
    };
}

/** Where a rider stands to press a floor's button with their right hand, and how they look at it. */
export function placeToPress(panel: CarCorner, count: number, floor: number, eyeHeight: number) {
    const down = Math.atan2(eyeHeight - buttonHeights(count)[floor], TO_PRESS);
    return standBefore(panel, TO_PRESS, CAR_PANEL.buttons - SHOULDER_ASIDE, down * NOD);
}

/** Where a rider sees every button well enough to touch one. */
export const placeToSee = (panel: CarCorner): Required<Omit<Destination, "isFacingFirst">> =>
    standBefore(panel, TO_SEE, 0, 0.42);

/** What is at a point on the view, from -1 to 1 each way, if that is the panel. */
export function touchOfPanel(
    { centre, facing, right }: CarCorner,
    count: number,
    eyes: Eyes,
    x: number,
    y: number,
): PanelTouch | null {
    const { along, rise } = sightThrough(eyes, x, y);
    const towards = along.x * facing.x + along.z * facing.z;
    if (towards > -1e-3) {
        return null;
    }
    const { position } = eyes;
    const distance = ((centre.x - position.x) * facing.x + (centre.z - position.z) * facing.z) / towards;
    const aside =
        (position.x + along.x * distance - centre.x) * right.x + (position.z + along.z * distance - centre.z) * right.z;
    const height = eyes.height + rise * distance;
    const isOnPanel =
        distance > 0 &&
        Math.abs(aside) < CAR_PANEL.width / 2 + SLIP &&
        height > CAR_PANEL.bottom - SLIP &&
        height < CAR_PANEL.top + SLIP;
    if (!isOnPanel) {
        return null;
    }
    const floor = buttonHeights(count).findIndex((row) => Math.abs(height - row) <= rowsApart(count) / 2);
    return { distance, floor: floor < 0 ? null : floor };
}

/** The same spot in the car of another floor, whose doors are somewhere else on its map. */
export function sameSpotInCar(
    from: DoorwaySide,
    to: DoorwaySide,
    { point, heading }: { readonly point: FloorPoint; readonly heading: number },
) {
    const turn = Math.atan2(to.facing.x, to.facing.z) - Math.atan2(from.facing.x, from.facing.z);
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const [x, z] = [point.x - from.doorway.centre.x, point.z - from.doorway.centre.z];
    return {
        point: { x: to.doorway.centre.x + x * cos + z * sin, z: to.doorway.centre.z + z * cos - x * sin },
        heading: heading + turn,
    };
}
