import { listModules, readModule } from "../../../core/__tests__/moduleBoundaries";
import { FlatMotion } from "../FlatMotion";
import { FlatPiece, FlatSurface, FlatVector, LEVEL } from "../FlatSurface";

const OPEN: FlatSurface = { friction: 0, pull: LEVEL, pieceBounce: 1, walls: [], pegs: [], pockets: [] };

function piece(x: number, z: number, speedX = 0, speedZ = 0, more: Partial<FlatPiece> = {}): FlatPiece {
    return { position: { x, z }, velocity: { x: speedX, z: speedZ }, radius: 0.05, mass: 1, ...more };
}

function distance(a: FlatVector, b: FlatVector): number {
    return Math.hypot(a.x - b.x, a.z - b.z);
}

describe("FlatMotion", () => {
    it("lets friction stop a piece after the distance it should", () => {
        const motion = new FlatMotion({ ...OPEN, friction: 0.5 }, [piece(0, 0, 3, 4)]);
        expect(motion.run(60)).toEqual([]);
        expect(motion.isAtRest).toBe(true);
        expect(motion.seconds).toBeCloseTo(10, 1);
        expect(distance(motion.pieces[0]!.position, { x: 0, z: 0 })).toBeCloseTo(25, 1);
    });

    it("hands all the speed over when one piece hits an equal one head on", () => {
        const motion = new FlatMotion(OPEN, [piece(0, 0, 1), piece(0.5, 0)]);
        const events = motion.run(1);
        expect(events).toEqual([{ kind: "pieces", first: 0, second: 1, atSeconds: expect.closeTo(0.4, 9) }]);
        expect(motion.pieces[0]!.velocity.x).toBeCloseTo(0, 9);
        expect(motion.pieces[1]!.velocity.x).toBeCloseTo(1, 9);
    });

    it("keeps the momentum of pieces of different weight", () => {
        const motion = new FlatMotion({ ...OPEN, pieceBounce: 0.6 }, [
            piece(0, 0, 2, 0.1, { mass: 3 }),
            piece(0.5, 0.03, -1, 0, { mass: 0.5 }),
        ]);
        expect(motion.run(1)).toHaveLength(1);
        const [a, b] = motion.pieces.map((one) => one!.velocity);
        expect(3 * a.x + 0.5 * b.x).toBeCloseTo(3 * 2 - 0.5, 9);
        expect(3 * a.z + 0.5 * b.z).toBeCloseTo(3 * 0.1, 9);
    });

    it("sends a piece off a wall at the angle it came, slowed only toward the wall", () => {
        const wall = { from: { x: 1, z: -5 }, to: { x: 1, z: 5 }, bounce: 0.5 };
        const motion = new FlatMotion({ ...OPEN, walls: [wall] }, [piece(0, 0, 2, 1)]);
        expect(motion.run(1)).toEqual([{ kind: "wall", piece: 0, wall: 0, atSeconds: expect.closeTo(0.475, 9) }]);
        expect(motion.pieces[0]!.velocity.x).toBeCloseTo(-1, 9);
        expect(motion.pieces[0]!.velocity.z).toBeCloseTo(1, 9);
    });

    it("bounces a piece off the end of a wall and off a peg", () => {
        const walls = [{ from: { x: 1, z: 0 }, to: { x: 2, z: 0 }, bounce: 1 }];
        const pegs = [{ position: { x: -1, z: 0 }, radius: 0.1, bounce: 1 }];
        const motion = new FlatMotion({ ...OPEN, walls, pegs }, [piece(0, 0, 1)]);
        expect(motion.run(3).map(({ kind }) => kind)).toEqual(["wall", "peg"]);
    });

    it.each([1, 100, 1e6])("stops a piece at a thin wall at %d metres a second", (speed) => {
        const walls = [{ from: { x: 1, z: -1 }, to: { x: 1, z: 1 }, bounce: 0 }];
        const motion = new FlatMotion({ ...OPEN, walls }, [piece(0, 0, speed)]);
        motion.run(2);
        expect(motion.pieces[0]!.position.x).toBeCloseTo(0.95, 7);
    });

    it.each([1, 100, 1e6])("drops a piece into a pocket at %d metres a second", (speed) => {
        const pockets = [{ position: { x: 1, z: 0.01 }, radius: 0.06 }];
        const motion = new FlatMotion({ ...OPEN, pockets }, [piece(0, 0, speed), piece(3, 0)]);
        expect(motion.run(2)).toEqual([expect.objectContaining({ kind: "pocket", piece: 0, pocket: 0 })]);
        expect(motion.pieces[0]).toBeNull();
        expect(motion.isAtRest).toBe(true);
    });

    it("lets a piece fall as far as gravity takes it", () => {
        const motion = new FlatMotion({ ...OPEN, pull: { x: 0, z: -9.81 } }, [piece(0, 0, 1, 2)]);
        motion.run(1);
        const { position, velocity } = motion.pieces[0]!;
        const seconds = motion.seconds;
        expect(position.x).toBeCloseTo(seconds, 6);
        expect(position.z).toBeCloseTo(2 * seconds - (9.81 * seconds * seconds) / 2, 6);
        expect(velocity.z).toBeCloseTo(2 - 9.81 * seconds, 6);
    });

    it("lets a piece come to rest between two pegs, without holding up another", () => {
        const pegs = [-0.06, 0.06].map((x) => ({ position: { x, z: 0 }, radius: 0.02, bounce: 0.5 }));
        const surface: FlatSurface = { ...OPEN, pull: { x: 0, z: -9.81 }, pegs };
        const motion = new FlatMotion(surface, [piece(0.001, 0.3), piece(5, 0)]);
        motion.run(5);
        const [held, falling] = motion.pieces.map((one) => one!.position);
        expect(distance(held, { x: 0, z: Math.sqrt(0.07 ** 2 - 0.06 ** 2) })).toBeLessThan(1e-3);
        expect(falling.z).toBeCloseTo((-9.81 * motion.seconds * motion.seconds) / 2, 4);
    });

    it("refuses pieces and surfaces that make no sense", () => {
        expect(() => new FlatMotion(OPEN, [piece(0, 0), piece(0.09, 0)])).toThrow("Pieces 0 and 1");
        expect(() => new FlatMotion(OPEN, [piece(0, NaN)])).toThrow("Piece 0");
        expect(() => new FlatMotion(OPEN, [piece(0, 0, 0, 0, { mass: 0 })])).toThrow("Piece 0");
        expect(() => new FlatMotion({ ...OPEN, pieceBounce: 1.1 }, [])).toThrow(RangeError);
        expect(() => new FlatMotion({ ...OPEN, friction: -1 }, [])).toThrow(RangeError);
        const point = { from: { x: 1, z: 1 }, to: { x: 1, z: 1 }, bounce: 1 };
        expect(() => new FlatMotion({ ...OPEN, walls: [point] }, [])).toThrow(RangeError);
    });
});

describe("Motion arithmetic", () => {
    it("uses only what every browser rounds alike", () => {
        const modules = listModules("casino/motion").filter((name) => !name.includes("__tests__"));
        expect(modules.length).toBeGreaterThan(0);
        for (const name of modules) {
            const source = readModule(name).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
            expect(source).not.toMatch(/\*\*|Math\./);
            const taken = [...source.matchAll(/\{([^{}]*)\} = Math;/g)].flatMap(([, names]) => names.split(","));
            expect(source.match(/\bMath\b/g)?.length ?? 0).toBe(source.match(/\} = Math;/g)?.length ?? 0);
            expect(["abs", "max", "min", "sqrt"]).toEqual(expect.arrayContaining(taken.map((each) => each.trim())));
        }
    });
});
