import type { ScreenCover } from "../../ui/MatchView";
import { EYE_HEIGHT } from "../components/FeltFraming";

/** The part of a table that must stay on the screen, round its middle, in scene units. */
export interface BoardBounds {
    readonly width: number;
    readonly depth: number;
}

export interface BoardFrame {
    readonly fieldOfView: number;
    /** Where the eyes are, from the middle of the table. */
    readonly x: number;
    readonly z: number;
    /** Whether the table's left end is at the top of the screen, because that shows it larger. */
    readonly isTurned: boolean;
}

/** Where to look straight down from, and how wide, so that the board fills what the panels leave of the screen. */
export function frameBoard({ width, depth }: BoardBounds, aspect: number, cover: ScreenCover): BoardFrame {
    const [freeWidth, freeHeight] = [1 - cover.right, 1 - cover.top - cover.bottom];
    const heightFor = (across: number, down: number): number =>
        Math.max(down / freeHeight, across / (freeWidth * aspect));
    const [upright, turned] = [heightFor(width, depth), heightFor(depth, width)];
    const isTurned = turned < upright;
    const seen = Math.min(upright, turned);
    // The middle of the free part is off the middle of the screen, so the eyes move the other way.
    const right = (cover.right / 2) * seen * aspect;
    const down = ((cover.bottom - cover.top) / 2) * seen;
    return {
        fieldOfView: 2 * Math.atan(seen / 2 / EYE_HEIGHT),
        // The player's right is toward -X, and toward them is +Z.
        ...(isTurned ? { x: -down, z: -right } : { x: -right, z: down }),
        isTurned,
    };
}
