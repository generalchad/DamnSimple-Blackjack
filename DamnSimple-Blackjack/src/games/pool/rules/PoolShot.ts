import { FlatMotion } from "../../../casino/motion/FlatMotion";
import type { FlatPiece, FlatVector, MotionEvent } from "../../../casino/motion/FlatSurface";
import type { PoolTable } from "./PoolTable";

/** Where each ball lies, by its number. Null for one that is off the table. The cue ball is number 0. */
export type BallPlaces = readonly (FlatVector | null)[];

export const HARDEST_SHOT = 100;
/** How far from the middle of the cue ball the tip may strike, in steps to each side. */
export const MOST_SPIN = 3;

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
    { aim, power, follow, side }: CueStroke,
): { motion: FlatMotion; balls: readonly number[] } {
    const length = Math.sqrt(aim.x * aim.x + aim.z * aim.z);
    const speed = cueBallSpeed(power);
    const velocity = { x: (aim.x / length) * speed, z: (aim.z / length) * speed };
    const turn = follow * TURN_PER_STEP;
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
            spin: { roll: { x: velocity.x * turn, z: velocity.z * turn }, side: -side * TURN_PER_STEP * speed },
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
    return { places: ends, potted, ...readEvents(events, balls), ...crossings(places, ends), seconds: motion.seconds };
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
