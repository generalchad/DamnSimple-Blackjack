import { CABINET_HEIGHT } from "../../casino/floor/FloorSurfaces";
import { distance, moved, Point, UP } from "../figures/Space";
import { lookAtAll, ScreenEdges, Sight } from "../seats/Sight";

/** An upright rectangle on the front of a cabinet, by its middle. In metres, seen by the player, from the floor up. */
export interface FrontPanel {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

const TRIM = 0.05;

/**
 * The painted body, between the brass foot and the brass cap. The player sits on its -Z side. It stands at the back of
 * the machine's place on the floor, so that the console in front of it fits there too.
 */
export const CABINET = { width: 0.72, front: -0.18, back: 0.38, bottom: 0.12, top: CABINET_HEIGHT - TRIM };
/** Where the front of the body is. */
export const FRONT = CABINET.front;

/** The opening that the reels show through. */
export const REEL_WINDOW: FrontPanel = { x: 0, y: 1.135, width: 0.54, height: 0.42 };

export const MARQUEE: FrontPanel = { x: 0, y: 1.72, width: 0.68, height: 0.185 };
/** The lit glass above the reels that shows what everything pays. */
export const PAY_GLASS: FrontPanel = { x: 0, y: 1.493, width: 0.68, height: 0.235 };
export const SIDE_PANELS: readonly FrontPanel[] = [-1, 1].map((side) => ({
    x: side * 0.32,
    y: REEL_WINDOW.y,
    width: 0.052,
    height: REEL_WINDOW.height,
}));
export const BELLY: FrontPanel = { x: 0, y: 0.4, width: 0.6, height: 0.4 };

/** The lit strip under the reels that says how a spin went, and the counter beside it that shows the bet. */
export const MESSAGE_STRIP: FrontPanel = { x: -0.09, y: 0.883, width: 0.48, height: 0.056 };
export const BET_METER: FrontPanel = { x: 0.25, y: 0.883, width: 0.17, height: 0.056 };

/** The sloping console under the reels, from the front of the body toward the player. */
export const CONSOLE = { width: 0.72, depth: 0.2, back: 0.845, front: 0.775, lip: 0.715, foot: 0.64 };
/** The upright front of the console. */
export const LIP: FrontPanel = { x: 0, y: 0.745, width: 0.7, height: 0.05 };
export const LIP_FRONT = FRONT - CONSOLE.depth;

const FALL = CONSOLE.back - CONSOLE.front;
const SLOPE = Math.hypot(CONSOLE.depth, FALL);
/** From the back of the console to its front edge, and straight out of it. */
const DOWN_CONSOLE: Point = { x: 0, y: -FALL / SLOPE, z: -CONSOLE.depth / SLOPE };
export const OUT_OF_CONSOLE: Point = { x: 0, y: CONSOLE.depth / SLOPE, z: -FALL / SLOPE };
/** How long the console is from back to front along its slope. */
export const CONSOLE_LENGTH = SLOPE;

/** A point over the console. @param down How far down the slope. @param out How far out of it. */
export function onConsole(x: number, down: number, out = 0): Point {
    return moved({ x, y: CONSOLE.back, z: FRONT }, [DOWN_CONSOLE, down], [OUT_OF_CONSOLE, out]);
}

/** The push buttons on the console: one for each chip, from the left, and the last one takes the whole bet back. */
export const PUSH_BUTTON = { radius: 0.042, out: 0.016, travel: 0.01, pitch: 0.112, count: 6 };

/** The middle of a button's top. @param depth How far in it is, from 0 to 1. */
export function buttonTop(button: number, depth = 0): Point {
    const { count, pitch, out, travel } = PUSH_BUTTON;
    return onConsole((button - (count - 1) / 2) * pitch, SLOPE / 2, out - travel * depth);
}

/** The handle on the player's right. It turns about its hub toward them. */
export const LEVER = { hub: { x: 0.4, y: 0.98, z: FRONT + 0.12 }, length: 0.4, knob: 0.03 };
const LEVER_TURN = { up: 0.06, down: 1.3 };

/** How far the handle is turned toward the player, in radians. @param way From 0 up to 1 down. */
export function leverAngle(way: number): number {
    return LEVER_TURN.up + (LEVER_TURN.down - LEVER_TURN.up) * way;
}

/** The middle of the knob. @param share Less than 1 for a point farther down the rod. */
export function leverTip(way: number, share = 1): Point {
    const angle = leverAngle(way);
    return moved(
        LEVER.hub,
        [UP, Math.cos(angle) * LEVER.length * share],
        [{ x: 0, y: 0, z: -1 }, Math.sin(angle) * LEVER.length * share],
    );
}

export type LampRow = "marquee" | "left" | "right" | "lip";

/** One small lamp on the front. */
export interface Lamp {
    readonly row: LampRow;
    readonly x: number;
    readonly y: number;
}

export const LAMP_RADIUS = 0.0085;
export const LAMP_PITCH = 0.034;

/** The lamps of one row are in order: round the marquee, down each side of the reels, and along the console. */
export const LAMPS: readonly Lamp[] = [
    ...round(MARQUEE, 0.013).map((at) => ({ row: "marquee" as const, ...at })),
    ...(["left", "right"] as const).flatMap((row, side) => {
        const { x, y, height } = SIDE_PANELS[side];
        const top = y + height / 2 - LAMP_PITCH / 2;
        return along(height - LAMP_PITCH).map((down) => ({ row, x, y: top - down }));
    }),
    ...along(LIP.width - LAMP_PITCH).map((across) => ({
        row: "lip" as const,
        x: across - (LIP.width - LAMP_PITCH) / 2,
        y: LIP.y,
    })),
];

/** Even steps from 0 to a length. */
export function along(length: number): number[] {
    const steps = Math.round(length / LAMP_PITCH);
    return Array.from({ length: steps + 1 }, (_, step) => (step / steps) * length);
}

function round({ x, y, width, height }: FrontPanel, inset: number): { x: number; y: number }[] {
    const [wide, high] = [width - 2 * inset, height - 2 * inset];
    const [across, down] = [along(wide).slice(1), along(high).slice(1)];
    const [left, top] = [x - wide / 2, y + high / 2];
    return [
        ...across.map((step) => ({ x: left + step, y: top })),
        ...down.map((step) => ({ x: left + wide, y: top - step })),
        ...across.map((step) => ({ x: left + wide - step, y: top - high })),
        ...down.map((step) => ({ x: left, y: top - high + step })),
    ];
}

/**
 * The reels are the front of a drum. The rows that show span the window from edge to edge, so symbols near the
 * top and bottom lean away.
 */
export const DRUM_RADIUS = 0.42;

/** The angle that one symbol covers on the drum. */
export function symbolAngle(rows: number): number {
    return (2 * Math.asin(REEL_WINDOW.height / 2 / DRUM_RADIUS)) / rows;
}

/** The middle of a row, measured up from the middle of the window. */
export function rowHeight(row: number, rows: number): number {
    return DRUM_RADIUS * Math.sin(((rows - 1) / 2 - row) * symbolAngle(rows));
}

/** The middle of a reel, measured from the middle of the window. */
export function reelOffset(reel: number, reelCount: number): number {
    return ((reel + 0.5) / reelCount - 0.5) * REEL_WINDOW.width;
}

/** What a player can take hold of or press. */
export type CabinetPart = { readonly kind: "handle" } | { readonly kind: "button"; readonly button: number };

/** How near to the handle a press still takes it: at the knob, and along the rod. */
const NEAR_HANDLE = { knob: 0.07, rod: 0.035 };

/**
 * What a player points at.
 * @param eye Where they look from.
 * @param way Where they look, one unit long.
 * @param lever How far down the handle is, from 0 to 1.
 */
export function partUnder(eye: Point, way: Point, lever: number): CabinetPart | null {
    const passes = (point: Point, reach: number): boolean => {
        const far = (point.x - eye.x) * way.x + (point.y - eye.y) * way.y + (point.z - eye.z) * way.z;
        return far > 0 && distance(point, moved(eye, [way, far])) < reach;
    };
    if (
        passes(leverTip(lever), NEAR_HANDLE.knob) ||
        [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].some((share) => passes(leverTip(lever, share), NEAR_HANDLE.rod))
    ) {
        return { kind: "handle" };
    }
    const { pitch, count } = PUSH_BUTTON;
    for (let button = 0; button < count; button++) {
        const top = buttonTop(button);
        const out = OUT_OF_CONSOLE;
        const fall = way.y * out.y + way.z * out.z;
        const far = ((top.y - eye.y) * out.y + (top.z - eye.z) * out.z) / fall;
        const at = moved(eye, [way, far]);
        // Next to each other, the buttons leave no gap that does nothing.
        if (far > 0 && Math.abs(at.x - top.x) <= pitch / 2 && distance({ ...at, x: top.x }, top) <= pitch / 2) {
            return { kind: "button", button };
        }
    }
    return null;
}

/** How much of a machine its player needs to see. */
export interface MachineView {
    /** Where the picture may end at the top. A small screen leaves out the most. The rest can be seen by looking up. */
    readonly tops: readonly number[];
    /** What has to be in view on the player's right. */
    readonly right: Point;
}

export const MECHANICAL_VIEW: MachineView = {
    tops: [
        CABINET.top - 0.02,
        PAY_GLASS.y + PAY_GLASS.height / 2 + 0.01,
        REEL_WINDOW.y + REEL_WINDOW.height / 2 + 0.02,
    ],
    right: { x: LEVER.hub.x + LEVER.knob, y: LEVER.hub.y, z: LEVER.hub.z },
};
/** Fingers need this much room for a button, in CSS pixels. */
const FINGER = 44;
/** A wider view than this looks stretched, so the player leans back instead, but no farther than this. */
const WIDEST = 1.1;
const LEAN_BACK = { step: 0.05, most: 1.6 };

/**
 * What a player sees who looks at the whole machine, or at as much of it as leaves the buttons large enough. In
 * metres.
 * @param eye Where their eyes are when they sit upright.
 * @param screenHeight In CSS pixels.
 */
export function cabinetSight(
    eye: Point,
    { tops, right }: MachineView,
    aspect: number,
    edges: ScreenEdges,
    screenHeight: number,
): Sight {
    let sight: Sight | null = null;
    for (const top of tops) {
        const points: Point[] = [
            ...[-1, 1].map((side) => ({ x: side * 0.36, y: top, z: FRONT })),
            ...[-1, 1].map((side) => ({ x: side * 0.34, y: CONSOLE.front - 0.02, z: LIP_FRONT })),
            right,
        ];
        for (let back = 0; back <= LEAN_BACK.most; back += LEAN_BACK.step) {
            sight = lookAtAll({ ...eye, z: eye.z - back }, points, aspect, edges);
            if (sight.fieldOfView <= WIDEST) {
                break;
            }
        }
        if (sight !== null && buttonPixels(sight, screenHeight) >= FINGER) {
            break;
        }
    }
    return sight!;
}

/** How large the room for one button is on the screen, in CSS pixels. */
export function buttonPixels({ eye, pitch, fieldOfView }: Sight, screenHeight: number): number {
    const { y, z } = buttonTop(0);
    const depth = (z - eye.z) * Math.cos(pitch) + (eye.y - y) * Math.sin(pitch);
    return ((PUSH_BUTTON.pitch / depth) * screenHeight) / (2 * Math.tan(fieldOfView / 2));
}
