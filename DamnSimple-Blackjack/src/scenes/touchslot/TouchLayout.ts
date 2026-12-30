import { distance, moved, Point } from "../figures/Space";
import {
    along,
    CABINET,
    CONSOLE,
    CONSOLE_LENGTH,
    FRONT,
    FrontPanel,
    Lamp,
    LAMP_PITCH,
    MachineView,
    onConsole,
    OUT_OF_CONSOLE,
} from "../slots/CabinetLayout";
import type { TapSpot } from "../slots/TapHands";

/** The touch screen, which is nearly the whole front of the machine above its console. In metres, as on a cabinet. */
export const SCREEN: FrontPanel = { x: 0, y: 1.341, width: 0.66, height: 0.962 };

/** What the screen shows, from the top. */
export const BANNER: FrontPanel = { x: 0, y: 1.737, width: 0.64, height: 0.15 };
export const PAY_TABLE: FrontPanel = { x: 0, y: 1.533, width: 0.64, height: 0.234 };
export const REELS: FrontPanel = { x: 0, y: 1.188, width: 0.62, height: 0.42 };
export const METERS: FrontPanel = { x: 0, y: 0.95, width: 0.62, height: 0.044 };

/** The chips to bet with, and at the end the one that takes the whole bet back. They are drawn on the screen. */
export const TOUCH_CHIPS = { y: 0.894, pitch: 0.104, radius: 0.03, reach: 0.042, count: 6 };

export function chipSpot(chip: number): TapSpot {
    const { count, pitch, y } = TOUCH_CHIPS;
    return { at: { x: (chip - (count - 1) / 2) * pitch, y, z: FRONT }, out: { x: 0, y: 0, z: -1 } };
}

/** The one real button, in the middle of the console. */
export const SPIN_BUTTON = { width: 0.24, depth: 0.1, out: 0.02, travel: 0.012 };

/** The middle of its top. @param pressed How far in it is, from 0 to 1. */
export function spinButtonTop(pressed = 0): Point {
    return onConsole(0, CONSOLE_LENGTH / 2, SPIN_BUTTON.out - SPIN_BUTTON.travel * pressed);
}

export const SPIN_SPOT: TapSpot = { at: spinButtonTop(1), out: OUT_OF_CONSOLE };

/** The strips of light down both edges of the machine, from the top. */
export const TOUCH_EDGE = { x: CABINET.width / 2 - 0.006, width: 0.018, front: FRONT - 0.012 };
export const TOUCH_LAMPS: readonly Lamp[] = (["left", "right"] as const).flatMap((row) => {
    const { top } = CABINET;
    const x = row === "left" ? -TOUCH_EDGE.x : TOUCH_EDGE.x;
    return along(top - CONSOLE.back - LAMP_PITCH).map((down) => ({ row, x, y: top - LAMP_PITCH / 2 - down }));
});

export const TOUCH_VIEW: MachineView = {
    tops: [CABINET.top - 0.02, PAY_TABLE.y + PAY_TABLE.height / 2 + 0.005, REELS.y + REELS.height / 2 + 0.01],
    right: { x: 0.35, y: 1.2, z: FRONT },
};

export type TouchPart = { readonly kind: "spin" } | { readonly kind: "chip"; readonly chip: number };

/** What a player points at. @param way Where they look from their eye, one unit long. */
export function touchedPart(eye: Point, way: Point): TouchPart | null {
    const top = spinButtonTop();
    const fall = way.y * OUT_OF_CONSOLE.y + way.z * OUT_OF_CONSOLE.z;
    const far = ((top.y - eye.y) * OUT_OF_CONSOLE.y + (top.z - eye.z) * OUT_OF_CONSOLE.z) / fall;
    const onButton = moved(eye, [way, far]);
    const { width, depth } = SPIN_BUTTON;
    if (
        far > 0 &&
        Math.abs(onButton.x) <= width / 2 + 0.01 &&
        distance({ ...onButton, x: 0 }, top) <= depth / 2 + 0.01
    ) {
        return { kind: "spin" };
    }
    const toScreen = (FRONT - eye.z) / way.z;
    const onScreen = moved(eye, [way, toScreen]);
    const { count, pitch, y, reach } = TOUCH_CHIPS;
    const chip = Math.floor(onScreen.x / pitch + count / 2);
    return toScreen > 0 && Math.abs(onScreen.y - y) <= reach && chip >= 0 && chip < count
        ? { kind: "chip", chip }
        : null;
}

/** The middle of one place on the reels. */
export function touchCell(reel: number, row: number, reelCount: number, rows: number): { x: number; y: number } {
    return {
        x: REELS.x + ((reel + 0.5) / reelCount - 0.5) * REELS.width,
        y: REELS.y + ((rows - 1) / 2 - row) * (REELS.height / rows),
    };
}
