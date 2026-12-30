import type { FlatVector } from "../../casino/motion/FlatSurface";
import { headingVector } from "../../casino/floor/FloorGeometry";
import { BULL_HEIGHT, RINGS } from "../../games/darts/rules/DartBoard";
import { axesOf } from "../figures/Skeleton";
import { lift, moved, Point } from "../figures/Space";
import { lookAtAll, lookFrom, ScreenEdges, Sight } from "../seats/Sight";
import { BOARD_Z } from "./DartPlan";
import { eyesAtLine } from "./DartPose";

/** Where somebody stands and looks. */
export interface Stand {
    readonly place: FlatVector;
    readonly heading: number;
    /** How far down they look, in radians. */
    readonly pitch: number;
}

const EYE_HEIGHT = 1.62;
/** How tall the view is, in radians, and half of the narrowest one from side to side, for a phone held upright. */
const FIELD_OF_VIEW = { walking: 1, outside: 0.8 };
const NARROWEST = 0.36;
/** Somebody who aims looks at nothing but the board, with this much round it, as a share of its size. */
const ROUND_BOARD = { aiming: 1.16, near: 1.06 };
/** Their eyes never narrow to less than this. */
const SHARPEST = 0.3;
/** From behind and above a player: on the way, and at the line. */
const OUTSIDE = {
    walking: { behind: 1.55, right: 0.42, height: 2 },
    atLine: { behind: 1.35, right: 0.62, height: 1.95 },
};
/** How far from the board a look at the darts in it is. */
const NEAR = 1.1;

function boardCorners(share: number): Point[] {
    const reach = (RINGS.board / 1000) * share;
    return [-1, 1].flatMap((x) => [-1, 1].map((y) => ({ x: x * reach, y: BULL_HEIGHT + y * reach, z: BOARD_Z })));
}

/** What a player on their feet sees. */
export function walkingSight({ place, heading, pitch }: Stand, isOutside: boolean, aspect: number): Sight {
    const { ahead, right } = axesOf(headingVector(heading));
    const { behind, right: aside, height } = OUTSIDE.walking;
    const eye = isOutside ? moved(lift(place, height), [ahead, -behind], [right, aside]) : lift(place, EYE_HEIGHT);
    const upright = 2 * Math.atan(Math.tan(NARROWEST) / aspect);
    return {
        eye,
        yaw: heading,
        pitch,
        fieldOfView: Math.max(FIELD_OF_VIEW.walking, upright),
        shift: { right: 0, up: 0 },
    };
}

/** What a player at the line sees: the board, clear of the panels. */
export function aimingSight({ place, heading }: Stand, isOutside: boolean, aspect: number, edges: ScreenEdges): Sight {
    if (isOutside) {
        const { ahead, right } = axesOf(headingVector(heading));
        const { behind, right: aside, height } = OUTSIDE.atLine;
        const eye = moved(lift(place, height), [ahead, -behind], [right, aside]);
        const target = { x: 0, y: BULL_HEIGHT - 0.12, z: BOARD_Z + 0.4 };
        const upright = 2 * Math.atan(Math.tan(0.3) / aspect);
        return lookFrom(eye, target, Math.max(FIELD_OF_VIEW.outside, upright));
    }
    const sight = lookAtAll(eyesAtLine(place, heading), boardCorners(ROUND_BOARD.aiming), aspect, edges);
    return { ...sight, fieldOfView: Math.max(SHARPEST, sight.fieldOfView) };
}

/** A look at the board from close by, straight on. */
export function nearSight(aspect: number, edges: ScreenEdges): Sight {
    return lookAtAll({ x: 0, y: BULL_HEIGHT, z: BOARD_Z + NEAR }, boardCorners(ROUND_BOARD.near), aspect, edges);
}
