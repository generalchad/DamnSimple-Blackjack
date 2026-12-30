import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { CuePlayer } from "./CuePlayer";
import type { FigureShot } from "./FigurePose";
import { lift, moved, Point, UP } from "../figures/Space";
import { awayFrom, TableEdge } from "./TableWalk";

/** Where a player sees the table from, and which way. */
export interface Sight {
    readonly eye: Point;
    readonly heading: number;
    /** How far down it looks, in radians. */
    readonly pitch: number;
}

const EYE_HEIGHT = 1.62;
/** Somebody with the cue on the table bends over a little. */
const READY = { height: 1.5, ahead: 0.16 };
/** How far behind the ball the eyes of a player who is down are, and how high above the cue, lowest and highest. */
const DOWN = { behind: 0.78, fromFeet: 0.42, low: 0.13, high: 0.62 };
/** What a player who is down looks at: a spot on the cloth this far past the ball. */
const LOOKS_PAST = 0.55;
/** From behind and above the player, for those who like to see their own figure. */
const OUTSIDE = {
    standing: { behind: 1.55, right: 0.42, height: 2 },
    down: { behind: 0.75, right: 0.3, height: 1.82, past: 0.25 },
};
/** The camera behind the player stays this near to the table, where no wall can be in the way. */
const FARTHEST_CAMERA = 2.05;

function keepNear(edge: TableEdge, place: FlatVector): FlatVector {
    const { x, z, gap } = awayFrom(edge, place);
    const over = Math.max(0, gap - FARTHEST_CAMERA);
    return { x: place.x - x * over, z: place.z - z * over };
}

function lookAt(eye: Point, target: Point): Sight {
    const [x, z] = [target.x - eye.x, target.z - eye.z];
    return { eye, heading: Math.atan2(x, z), pitch: Math.atan2(eye.y - target.y, Math.hypot(x, z)) };
}

/** What a player on their feet sees. */
export function standingSight(
    { place, way, heading, pitch, posture }: CuePlayer,
    edge: TableEdge,
    isOutside: boolean,
): Sight {
    const ahead = lift(way, 0);
    const right = { x: way.z, y: 0, z: -way.x };
    if (isOutside) {
        const { behind, right: aside, height } = OUTSIDE.standing;
        const eye = moved(lift(place, 0), [ahead, -behind], [right, aside]);
        return { eye: lift(keepNear(edge, eye), height), heading, pitch };
    }
    const isReady = posture === "ready";
    return {
        eye: moved(lift(place, isReady ? READY.height : EYE_HEIGHT), [ahead, isReady ? READY.ahead : 0]),
        heading,
        pitch,
    };
}

/** What a player who is down sees: along the cue, over the ball. */
export function downSight(
    { ball, way, stance, table }: FigureShot,
    cloth: number,
    raised: number,
    isOutside: boolean,
): Sight {
    const { position, radius } = ball;
    const ahead = lift(way, 0);
    const right = { x: way.z, y: 0, z: -way.x };
    const middle = lift(position, cloth + radius);
    const behind = (position.x - stance.feet.x) * way.x + (position.z - stance.feet.z) * way.z;
    if (isOutside) {
        const { behind: back, right: aside, height, past } = OUTSIDE.down;
        const spot = keepNear(table.edge, moved(middle, [ahead, -behind - back], [right, aside]));
        return lookAt(lift(spot, height + raised * 0.2), moved(middle, [ahead, past]));
    }
    const back = Math.max(DOWN.behind, stance.support === "rest" ? behind - DOWN.fromFeet : 0);
    const above = DOWN.low + (DOWN.high - DOWN.low) * raised + (stance.support === "rest" ? 0.12 : 0);
    const eye = moved(middle, [ahead, -back], [UP, back * stance.slope + above]);
    return lookAt(eye, moved(middle, [ahead, LOOKS_PAST]));
}
