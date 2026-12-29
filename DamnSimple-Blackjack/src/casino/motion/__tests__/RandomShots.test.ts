import { FlatMotion } from "../FlatMotion";
import { FlatPiece, FlatSurface, FlatVector, LEVEL } from "../FlatSurface";
import { fingerprintOfShots, poolBreak, randomShot, Shot } from "./fixtures/RandomShots";

/** A tenth of a micrometre. */
const TOUCHING = 1e-7;

type Pieces = readonly (FlatPiece | null)[];

function distance(a: FlatVector, b: FlatVector): number {
    return Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
}

function energyOf({ pull }: FlatSurface, pieces: Pieces): number {
    let energy = 0;
    for (const piece of pieces) {
        if (piece !== null) {
            const { position, velocity, mass } = piece;
            const height = -(pull.x * position.x + pull.z * position.z);
            energy += mass * ((velocity.x ** 2 + velocity.z ** 2) / 2 + height);
        }
    }
    return energy;
}

function momentumOf(pieces: Pieces): FlatVector {
    const inPlay = pieces.filter((piece) => piece !== null);
    return {
        x: inPlay.reduce((sum, { mass, velocity }) => sum + mass * velocity.x, 0),
        z: inPlay.reduce((sum, { mass, velocity }) => sum + mass * velocity.z, 0),
    };
}

function distanceToWall({ from, to }: FlatSurface["walls"][number], { x, z }: FlatVector): number {
    const along = { x: to.x - from.x, z: to.z - from.z };
    const share = ((x - from.x) * along.x + (z - from.z) * along.z) / (along.x ** 2 + along.z ** 2);
    const nearest = Math.min(1, Math.max(0, share));
    return distance({ x, z }, { x: from.x + along.x * nearest, z: from.z + along.z * nearest });
}

/** How far the two things that are most inside each other reach in, or 0. */
function deepestOverlap({ walls, pegs }: FlatSurface, pieces: Pieces): number {
    let deepest = 0;
    pieces.forEach((piece, i) => {
        if (piece === null) {
            return;
        }
        const { position, radius } = piece;
        for (let j = i + 1; j < pieces.length; j++) {
            const other = pieces[j];
            if (other !== null) {
                deepest = Math.max(deepest, radius + other.radius - distance(position, other.position));
            }
        }
        for (const peg of pegs) {
            deepest = Math.max(deepest, radius + peg.radius - distance(position, peg.position));
        }
        for (const wall of walls) {
            deepest = Math.max(deepest, radius - distanceToWall(wall, position));
        }
    });
    return deepest;
}

function isInsideBox(pieces: Pieces): boolean {
    return pieces.every((piece) => {
        return piece === null || (Math.abs(piece.position.x) < 0.7 && Math.abs(piece.position.z) < 0.5);
    });
}

function follow({ surface, pieces }: Shot, seconds: number, check: (pieces: Pieces) => void): FlatMotion {
    const motion = new FlatMotion(surface, pieces);
    while (!motion.isAtRest && motion.seconds < seconds) {
        motion.step();
        check(motion.pieces);
    }
    return motion;
}

describe("Shots by FlatMotion", () => {
    it("never gain energy, overlap or leave the table, in hundreds of random ones", () => {
        // Expecting something at every step would take most of the test's time.
        const faults: string[] = [];
        for (let seed = 0; seed < 400; seed++) {
            const shot = randomShot(seed, false);
            let energy = energyOf(shot.surface, shot.pieces);
            const allowed = 1e-9 * (1 + Math.abs(energy));
            follow(shot, 2, (pieces) => {
                const now = energyOf(shot.surface, pieces);
                const overlap = deepestOverlap(shot.surface, pieces);
                if (now > energy + allowed || overlap > TOUCHING || !isInsideBox(pieces)) {
                    faults.push(`Shot ${seed}: energy ${energy} to ${now}, overlap ${overlap}`);
                }
                energy = now;
            });
        }
        expect(faults).toEqual([]);
    });

    it("run a full pool break until every ball rests or has dropped", () => {
        const shot = poolBreak();
        let overlap = 0;
        const motion = follow(shot, 60, (pieces) => {
            overlap = Math.max(overlap, deepestOverlap(shot.surface, pieces));
        });
        expect(overlap).toBeLessThan(TOUCHING);
        expect(motion.isAtRest).toBe(true);
        const moved = motion.pieces.filter(
            (piece, i) => piece === null || distance(piece.position, shot.pieces[i].position) > 0.05,
        );
        expect(moved.length).toBeGreaterThan(12);
    });

    it("pass all the momentum of a break on, through balls that touch each other", () => {
        const { surface, pieces } = poolBreak();
        const motion = new FlatMotion({ ...surface, friction: 0, pull: LEVEL, walls: [], pockets: [] }, pieces);
        motion.run(0.2);
        const speeds = motion.pieces.map((piece) => Math.hypot(piece!.velocity.x, piece!.velocity.z));
        expect(Math.min(...speeds)).toBeGreaterThan(0);
        const { x, z } = momentumOf(motion.pieces);
        expect(x).toBeCloseTo(10, 9);
        expect(z).toBeCloseTo(0, 9);
    });

    it("are the ones that every browser gives", () => {
        // `e2e/flat-motion.spec.ts` compares the same shots. If this changes, so does every shot in every game.
        expect(fingerprintOfShots(2000, 1)).toBe(1404611845);
    });
});
