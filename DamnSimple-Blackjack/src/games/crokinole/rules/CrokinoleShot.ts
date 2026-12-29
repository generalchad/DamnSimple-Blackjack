import { FlatMotion } from "../../../casino/motion/FlatMotion";
import type { FlatPiece, FlatVector } from "../../../casino/motion/FlatSurface";
import { CROKINOLE_SURFACE, DISC_RADIUS, distanceFromMiddle, LINES } from "./CrokinoleBoard";

/** A disc on the board, and the player it belongs to. */
export interface Disc extends FlatVector {
    readonly owner: number;
}

export interface DiscFlick {
    /** Where the disc starts, on the outer line. */
    readonly place: FlatVector;
    /** Its length does not matter. */
    readonly aim: FlatVector;
    /** From 1 to 100. */
    readonly power: number;
}

export interface FlickResult {
    /** The discs that are still on the board, the one that was shot last. */
    readonly discs: readonly Disc[];
    /** The owners of the discs that dropped into the hole. */
    readonly sunk: readonly number[];
    /** Whether one of the shooter's discs struck one of the other player's. */
    readonly hasHitOther: boolean;
    /** Whether the disc that was shot, or one that it struck, got to the middle ring. */
    readonly hasReachedRing: boolean;
    /** The discs from before that nothing touched. */
    readonly untouched: readonly Disc[];
    readonly seconds: number;
}

/** Whether there is room on the line for one more disc. */
export function isFreeStart(discs: readonly Disc[], { x, z }: FlatVector): boolean {
    return discs.every((disc) => distanceFromMiddle({ x: disc.x - x, z: disc.z - z }) > 2 * DISC_RADIUS);
}

const LONGEST_SECONDS = 20;

/** In metres a second. A little over half gets a disc from the line to the middle. */
export function discSpeed(power: number): number {
    const share = power / 100;
    return 0.2 + share + 2 * share * share;
}

/** The discs as the shot begins. Playing this back shows the same shot that the rules judged. */
export function startFlick(discs: readonly Disc[], { place, aim, power }: DiscFlick): FlatMotion {
    const length = distanceFromMiddle(aim);
    const speed = discSpeed(power);
    const pieceAt = ({ x, z }: FlatVector, velocity: FlatVector): FlatPiece => ({
        position: { x, z },
        velocity,
        radius: DISC_RADIUS,
        mass: 1,
    });
    return new FlatMotion(CROKINOLE_SURFACE, [
        ...discs.map((disc) => pieceAt(disc, { x: 0, z: 0 })),
        pieceAt(place, { x: (aim.x / length) * speed, z: (aim.z / length) * speed }),
    ]);
}

/** Plays a shot to its end. The same shot always ends the same way, on every computer. */
export function playFlick(before: readonly Disc[], flick: DiscFlick, player: number): FlickResult {
    const motion = startFlick(before, flick);
    const events = motion.run(LONGEST_SECONDS);
    const owners = [...before.map(({ owner }) => owner), player];
    const moved = new Set([before.length]);
    const sunk: number[] = [];
    let hasHitOther = false;
    let hasReachedRing = false;
    for (const event of events) {
        if (event.kind === "pieces") {
            moved.add(event.first).add(event.second);
            hasHitOther ||= owners[event.first] !== owners[event.second];
        } else if (event.kind === "pocket") {
            sunk.push(owners[event.piece]);
            hasReachedRing = true;
        }
    }
    const discs: Disc[] = [];
    motion.pieces.forEach((piece, index) => {
        const distance = piece === null ? null : distanceFromMiddle(piece.position);
        // A disc that touches the outer line is off the board.
        if (piece !== null && distance !== null && distance + DISC_RADIUS < LINES.outer) {
            discs.push({ ...piece.position, owner: owners[index] });
            hasReachedRing ||= moved.has(index) && distance - DISC_RADIUS <= LINES.fifteen;
        }
    });
    const untouched = before.filter((_, index) => !moved.has(index));
    return { discs, sunk, hasHitOther, hasReachedRing, untouched, seconds: motion.seconds };
}
