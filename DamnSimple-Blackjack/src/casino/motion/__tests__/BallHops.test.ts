import { FlatMotion, STEP_SECONDS } from "../FlatMotion";
import type { Air, FlatPiece, FlatSurface, FlatVector, Lift } from "../FlatSurface";
import { BALL_RADIUS, boxWalls, poolBreak, POOL_LENGTH, POOL_WIDTH, randomShot } from "./fixtures/RandomShots";

const AIR: Air = {
    gravity: 9.81,
    bounce: 0.5,
    wallHeight: 0.04,
    halfLength: POOL_LENGTH / 2,
    halfWidth: POOL_WIDTH / 2,
};
const CLOTH: FlatSurface = {
    friction: 0.14,
    grip: 2,
    pull: { x: 0, z: 0 },
    pieceBounce: 0.95,
    walls: boxWalls(POOL_LENGTH, POOL_WIDTH, 0.74),
    pegs: [],
    pockets: [{ position: { x: 0, z: POOL_WIDTH / 2 }, radius: 0.06 }],
    air: AIR,
};

function ball(position: FlatVector, velocity: FlatVector = { x: 0, z: 0 }, lift?: Lift): FlatPiece {
    return { position, velocity, radius: BALL_RADIUS, mass: 1, ...(lift && { lift }) };
}

/** Of everything that moves, up, along and turning, with height counted in. */
function energyOf(motion: FlatMotion): number {
    return motion.pieces.reduce((sum, piece) => {
        if (piece === null) {
            return sum;
        }
        const { velocity, spin, lift, mass } = piece;
        const squares = [velocity.x, velocity.z, lift?.speed ?? 0].map((speed) => speed * speed);
        const turning = [spin!.roll.x, spin!.roll.z, spin!.side].map((speed) => 0.4 * speed * speed);
        const height = 2 * AIR.gravity * (lift?.height ?? 0);
        return sum + mass * ([...squares, ...turning].reduce((total, square) => total + square, 0) + height);
    }, 0);
}

it("gives every flat shot the same result with air as without", () => {
    const shots = [poolBreak(), ...Array.from({ length: 20 }, (_, seed) => randomShot(seed * 2))];
    for (const { surface, pieces } of shots) {
        const [flat, airy] = [surface, { ...surface, air: AIR }].map((table) => new FlatMotion(table, pieces));
        expect(airy.run(6)).toEqual(flat.run(6));
        expect(airy.pieces).toEqual(flat.pieces);
    }
});

it("flies as high and as far as gravity says, then hops lower each time and rolls on", () => {
    const motion = new FlatMotion(CLOTH, [ball({ x: -1, z: 0 }, { x: 1.5, z: 0 }, { height: 0, speed: 1.2 })]);
    const heights: number[] = [];
    const landings: number[] = [];
    while (!motion.isAtRest) {
        landings.push(...motion.step().flatMap(({ kind, atSeconds }) => (kind === "landing" ? [atSeconds] : [])));
        heights.push(motion.pieces[0]?.lift?.height ?? 0);
    }
    expect(Math.max(...heights)).toBeCloseTo(1.2 ** 2 / (2 * AIR.gravity), 4);
    expect(landings[0]).toBeCloseTo((2 * 1.2) / AIR.gravity, 3);
    const flights = landings.map((time, index) => time - (landings[index - 1] ?? 0));
    expect(landings.length).toBeGreaterThan(2);
    flights.slice(1).forEach((flight, index) => expect(flight / flights[index]).toBeCloseTo(AIR.bounce, 2));
    expect(motion.pieces[0]!.lift).toBeUndefined();
});

it("flies over a ball that it clears, and hits one that it does not", () => {
    const over = (speed: number): readonly string[] => {
        const motion = new FlatMotion(CLOTH, [
            ball({ x: -0.8, z: 0 }, { x: 2, z: 0 }, { height: 0, speed }),
            ball({ x: -0.5, z: 0 }),
        ]);
        return motion.run(0.4).map(({ kind }) => kind);
    };
    expect(over(1.6)).not.toContain("pieces");
    expect(over(0.6)).toContain("pieces");
});

it("comes back up from a ball that it lands on, and pushes that ball away", () => {
    const motion = new FlatMotion(CLOTH, [
        ball({ x: 0.02, z: 0 }, { x: 0, z: 0 }, { height: 0.2, speed: 0 }),
        ball({ x: 0, z: 0 }),
    ]);
    expect(motion.run(1)[0].kind).toBe("pieces");
    const [top, under] = motion.pieces;
    expect(top!.position.x).toBeGreaterThan(0.1);
    expect(under!.position.x).toBeLessThan(-0.01);
});

it("throws a ball up that it presses into the cloth", () => {
    const motion = new FlatMotion(CLOTH, [
        ball({ x: 0, z: 0 }, { x: 4, z: 0 }, { height: 0.06, speed: 0 }),
        ball({ x: 0.2, z: 0 }),
    ]);
    motion.run(0.08);
    expect(motion.pieces[1]!.lift!.height).toBeGreaterThan(0.01);
});

it("bounces off a cushion that is higher than the ball, and leaves over one that is lower", () => {
    const at = (speed: number): FlatMotion =>
        new FlatMotion(CLOTH, [ball({ x: 1, z: 0 }, { x: 2, z: 0 }, { height: 0, speed })]);
    expect(
        at(0.5)
            .run(3)
            .map(({ kind }) => kind),
    ).toContain("wall");
    const leaving = at(1.5);
    const events = leaving.run(3);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "left", piece: 0, position: { z: 0 }, velocity: { x: 2, z: 0 } });
    expect(events[0].kind === "left" && events[0].position.x).toBeCloseTo(AIR.halfLength, 9);
    expect(events[0].kind === "left" && events[0].lift.height).toBeGreaterThan(AIR.wallHeight);
    expect(leaving.pieces).toEqual([null]);
    expect(leaving.isAtRest).toBe(true);
});

it("drops into a pocket only from low enough", () => {
    const kinds = (speed: number): readonly string[] =>
        new FlatMotion(CLOTH, [ball({ x: 0, z: 0.5 }, { x: 0, z: 1.5 }, { height: 0, speed })])
            .run(2)
            .map(({ kind }) => kind);
    expect(kinds(0.3)).toContain("pocket");
    expect(kinds(1.5)).toEqual(["left"]);
});

it("draws back out of a hop when it turns backwards", () => {
    const spin = { roll: { x: -4, z: 0 }, side: 0 };
    const motion = new FlatMotion(CLOTH, [
        { ...ball({ x: 0, z: 0 }, { x: 0.5, z: 0 }, { height: 0, speed: 1 }), spin },
    ]);
    motion.run(0.2);
    expect(motion.pieces[0]!.velocity.x).toBe(0.5);
    motion.run(8);
    expect(motion.pieces[0]!.position.x).toBeLessThan(0);
});

it("never gains energy, however many balls hop", () => {
    for (let seed = 0; seed < 12; seed++) {
        const { pieces } = poolBreak(3 + seed * 0.4, 0.002 * seed);
        const [cue, ...rack] = pieces;
        const flying = rack.map((piece, index) =>
            index % 4 === seed % 4 ? { ...piece, lift: { height: 0.1 + 0.02 * index, speed: -1 } } : piece,
        );
        const motion = new FlatMotion(CLOTH, [{ ...cue, lift: { height: 0, speed: 0.3 + seed * 0.12 } }, ...flying]);
        let last = energyOf(motion);
        while (!motion.isAtRest && motion.seconds < 2) {
            motion.step();
            const next = energyOf(motion);
            expect(next).toBeLessThanOrEqual(last + 1e-9);
            last = next;
        }
    }
});

it("gives the same hops every time", () => {
    const play = (): FlatMotion => {
        const [cue, ...rack] = poolBreak(6).pieces;
        const motion = new FlatMotion(CLOTH, [{ ...cue, lift: { height: 0, speed: 0.9 } }, ...rack]);
        motion.run(10);
        return motion;
    };
    expect(play().pieces).toEqual(play().pieces);
});

it("refuses a ball in the air where there is none, and air that makes no sense", () => {
    const flying = ball({ x: 0, z: 0 }, { x: 0, z: 0 }, { height: 0.1, speed: 0 });
    expect(() => new FlatMotion(poolBreak().surface, [flying])).toThrow(RangeError);
    expect(() => new FlatMotion({ ...CLOTH, air: { ...AIR, bounce: 1 } }, [flying])).toThrow(RangeError);
    expect(() => new FlatMotion(CLOTH, [{ ...flying, lift: { height: -1, speed: 0 } }])).toThrow(RangeError);
    expect(STEP_SECONDS).toBe(0.002);
});
