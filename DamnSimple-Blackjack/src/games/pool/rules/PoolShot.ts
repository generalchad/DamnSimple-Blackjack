import { FlatMotion } from "../../../casino/motion/FlatMotion";
import type { FlatPiece, FlatVector, MotionEvent } from "../../../casino/motion/FlatSurface";
import type { PoolTable } from "./PoolTable";

/** Where each ball lies, by its number. Null for one that is off the table. The cue ball is number 0. */
export type BallPlaces = readonly (FlatVector | null)[];

export const HARDEST_SHOT = 100;
/** How far from the middle of the cue ball the tip may strike, in steps to each side. */
export const MOST_SPIN = 3;

/**
 * How steeply the cue can point down at the ball, step by step from level. Written out as the share of a shot that goes
 * ahead and the share that goes down, because not every computer works out a sine to the same last digit.
 */
const RAISES = [
    { degrees: 0, ahead: 1, down: 0 },
    { degrees: 9, ahead: 0.98769, down: 0.15643 },
    { degrees: 18, ahead: 0.95106, down: 0.30902 },
    { degrees: 27, ahead: 0.89101, down: 0.45399 },
    { degrees: 36, ahead: 0.80902, down: 0.58779 },
    { degrees: 45, ahead: 0.70711, down: 0.70711 },
] as const;
export const MOST_RAISE = RAISES.length - 1;

/** How many degrees the cue points down for a step, and how much it rises for each metre behind the ball. */
export function raiseOf(step: number): { readonly degrees: number; readonly slope: number } {
    const { degrees, ahead, down } = RAISES[step];
    return { degrees, slope: down / ahead };
}

/** How the cue strikes. */
export interface CueStroke {
    /** The way the cue points. Its length does not matter. */
    readonly aim: FlatVector;
    /** From 1 to `HARDEST_SHOT`. */
    readonly power: number;
    /** Above the middle is follow, and below it draw. */
    readonly follow: number;
    /** To the right of the middle, as the player sees it, or to the left below 0. */
    readonly side: number;
    /** From 0 for a level cue to `MOST_RAISE`. It drives the ball into the cloth, so that it hops. */
    readonly raise: number;
}

export interface PottedBall {
    readonly ball: number;
    readonly pocket: number;
}

/** Everything that the rules of any cue game ask about a shot. */
export interface ShotResult {
    readonly places: BallPlaces;
    /** In the order in which they dropped. */
    readonly potted: readonly PottedBall[];
    /** The first ball that the cue ball touched, or null if it touched none. */
    readonly firstHit: number | null;
    /** Whether any ball touched a cushion after that. */
    readonly hasReachedCushion: boolean;
    /** How many different balls, without the cue ball, touched a cushion. */
    readonly cushionedBalls: number;
    /** How many balls, without the cue ball, crossed the middle of the table towards the head. */
    readonly crossedMiddle: number;
    /** The balls that flew over the cushions, in the order in which they left. */
    readonly offTable: readonly number[];
    /** Whether the cue ball hopped over the ball that it would have hit first if it had stayed on the cloth. */
    readonly hasJumped: boolean;
    readonly seconds: number;
}

/** Nothing rolls for this long. It only keeps a fault from running for ever. */
const LONGEST_SHOT_SECONDS = 40;
/** How fast the rim turns for each step away from the middle, as a share of the ball's speed. */
const TURN_PER_STEP = 0.42;

/** In metres a second. A light touch barely moves the ball, and the hardest shot is a strong break. */
export function cueBallSpeed(power: number): number {
    const share = power / HARDEST_SHOT;
    return 0.25 + 1.9 * share + 5.6 * share * share;
}

function massOf(radius: number, { ballRadius }: PoolTable): number {
    const share = radius / ballRadius;
    return share * share * share;
}

/** The balls as they set off. Playing this back shows the same shot that the rules judged. */
export function startShot(
    table: PoolTable,
    places: BallPlaces,
    { aim, power, follow, side, raise }: CueStroke,
    canHop = true,
): { motion: FlatMotion; balls: readonly number[] } {
    const length = Math.sqrt(aim.x * aim.x + aim.z * aim.z);
    const { ahead, down } = RAISES[raise];
    const speed = cueBallSpeed(power) * ahead;
    const hop = cueBallSpeed(power) * down * (table.surface.air?.bounce ?? 0);
    const velocity = { x: (aim.x / length) * speed, z: (aim.z / length) * speed };
    const turn = follow * TURN_PER_STEP;
    // Struck from above beside its middle, a ball also turns to that side, and curves there.
    const curve = (side * TURN_PER_STEP * down) / ahead;
    const balls = places.flatMap((place, ball) => (place === null ? [] : [ball]));
    const pieces = balls.map((ball): FlatPiece => {
        const position = places[ball]!;
        if (ball !== 0) {
            const still = { x: 0, z: 0 };
            return { position, velocity: still, radius: table.ballRadius, mass: 1 };
        }
        return {
            position,
            velocity,
            radius: table.cueBallRadius,
            mass: massOf(table.cueBallRadius, table),
            // Struck on the right, a ball turns to the left as seen from above.
            spin: {
                roll: {
                    x: velocity.x * turn + velocity.z * curve,
                    z: velocity.z * turn - velocity.x * curve,
                },
                side: -side * TURN_PER_STEP * speed,
            },
            ...(canHop && hop > 0 && { lift: { height: 0, speed: hop } }),
        };
    });
    return { motion: new FlatMotion(table.surface, pieces), balls };
}

/** Plays a shot to its end. The same shot always ends the same way, on every computer. */
export function playShot(table: PoolTable, places: BallPlaces, stroke: CueStroke): ShotResult {
    const { motion, balls } = startShot(table, places, stroke);
    const events = motion.run(LONGEST_SHOT_SECONDS);
    const potted: PottedBall[] = events.flatMap((event) =>
        event.kind === "pocket" ? [{ ball: balls[event.piece], pocket: event.pocket }] : [],
    );
    const offTable = events.flatMap((event) => (event.kind === "left" ? [balls[event.piece]] : []));
    const ends: (FlatVector | null)[] = places.map(() => null);
    motion.pieces.forEach((piece, index) => {
        if (piece === null) {
            return;
        }
        const ball = balls[index];
        if (isOffBed(table, piece.position)) {
            // It came to rest in the mouth of a pocket, past the edge, where it would topple in.
            potted.push({ ball, pocket: nearestPocket(table, piece.position) });
        } else {
            ends[ball] = piece.position;
        }
    });
    const read = readEvents(events, balls);
    return {
        places: ends,
        potted,
        ...read,
        ...crossings(places, ends),
        offTable,
        hasJumped: stroke.raise > 0 && isJump(table, places, stroke, read.firstHit),
        seconds: motion.seconds,
    };
}

function isJump(table: PoolTable, places: BallPlaces, stroke: CueStroke, firstHit: number | null): boolean {
    const { motion, balls } = startShot(table, places, stroke, false);
    while (!motion.isAtRest && motion.seconds < LONGEST_SHOT_SECONDS) {
        const { firstHit: onCloth } = readEvents(motion.step(), balls);
        if (onCloth !== null) {
            return onCloth !== firstHit;
        }
    }
    return false;
}

function readEvents(events: readonly MotionEvent[], balls: readonly number[]) {
    let firstHit: number | null = null;
    let hasReachedCushion = false;
    const cushioned = new Set<number>();
    for (const event of events) {
        if (event.kind === "pieces" && firstHit === null && balls[event.first] === 0) {
            firstHit = balls[event.second];
        } else if (event.kind === "wall") {
            hasReachedCushion ||= firstHit !== null;
            cushioned.add(balls[event.piece]);
        }
    }
    cushioned.delete(0);
    return { firstHit, hasReachedCushion, cushionedBalls: cushioned.size };
}

function crossings(before: BallPlaces, after: BallPlaces): { crossedMiddle: number } {
    const crossed = after.filter((end, ball) => ball > 0 && end !== null && end.x < 0 && (before[ball]?.x ?? 0) > 0);
    return { crossedMiddle: crossed.length };
}

function isOffBed({ length, width }: PoolTable, { x, z }: FlatVector): boolean {
    return Math.abs(x) > length / 2 || Math.abs(z) > width / 2;
}

function nearestPocket({ surface: { pockets } }: PoolTable, { x, z }: FlatVector): number {
    const distances = pockets.map(({ position }) => (position.x - x) ** 2 + (position.z - z) ** 2);
    return distances.indexOf(Math.min(...distances));
}
