import { DIE_FACES } from "../Dice";
import {
    dieKeyframes,
    DiePose,
    DieThrow,
    FACE_NORMALS,
    planDieThrow,
    rotateVector,
    sampleDieThrow,
    Vector,
} from "../DiceMotion";

const SIZE = 0.4;
const SETUP = { from: { x: -2, z: 1 }, rest: { x: 0.5, z: -0.3 }, size: SIZE, dropHeight: 1.2 };
const CORNERS: Vector[] = [-1, 1].flatMap((x) =>
    [-1, 1].flatMap((y) => [-1, 1].map((z) => ({ x: (x * SIZE) / 2, y: (y * SIZE) / 2, z: (z * SIZE) / 2 }))),
);

/** Throws of one face at many resting angles and spins. */
const throwsOf = (face: DieThrow["face"]): DieThrow[] =>
    Array.from({ length: 24 }, (_, i) => ({ ...SETUP, face, turns: 1.5 + (i % 5) / 4, restYaw: (i * Math.PI) / 12 }));

const lowestPoint = ({ position, rotation }: DiePose): number =>
    position.y + Math.min(...CORNERS.map((corner) => rotateVector(corner, rotation).y));

describe("a thrown die", () => {
    it.each(DIE_FACES)("lands square with %i on top, at its spot", (face) => {
        for (const dieThrow of throwsOf(face)) {
            const { position, rotation } = sampleDieThrow(dieThrow, 1);
            const up = rotateVector(FACE_NORMALS[face], rotation);
            expect(up.x).toBeCloseTo(0, 10);
            expect(up.y).toBeCloseTo(1, 10);
            expect(up.z).toBeCloseTo(0, 10);
            expect(position.x).toBeCloseTo(SETUP.rest.x, 10);
            expect(position.y).toBeCloseTo(SIZE / 2, 10);
            expect(position.z).toBeCloseTo(SETUP.rest.z, 10);
            for (const other of DIE_FACES.filter((candidate) => candidate !== face)) {
                expect(rotateVector(FACE_NORMALS[other], rotation).y).toBeLessThan(0.001);
            }
        }
    });

    it.each(DIE_FACES)("turns to its resting angle about the vertical showing %i", (face) => {
        const still = sampleDieThrow({ ...SETUP, face, turns: 2, restYaw: 0 }, 1).rotation;
        const turned = sampleDieThrow({ ...SETUP, face, turns: 2, restYaw: Math.PI / 2 }, 1).rotation;
        for (const normal of Object.values(FACE_NORMALS)) {
            const before = rotateVector(normal, still);
            const after = rotateVector(normal, turned);
            expect(after.x).toBeCloseTo(before.z, 10);
            expect(after.y).toBeCloseTo(before.y, 10);
            expect(after.z).toBeCloseTo(-before.x, 10);
        }
    });

    it("never sinks into the table, and touches it at each bounce and all through the roll-out", () => {
        for (const face of DIE_FACES) {
            const gaps = dieKeyframes(throwsOf(face)[7], 2_001).map((frame) => ({
                time: frame.time,
                gap: lowestPoint(frame),
            }));
            expect(Math.min(...gaps.map(({ gap }) => gap))).toBeGreaterThan(-1e-9);
            expect(gaps[0].gap).toBeCloseTo(SETUP.dropHeight, 10);
            const touches = gaps.filter(
                ({ gap }, i) => i > 0 && i < 1_500 && gap < 0.02 && gap <= gaps[i - 1].gap && gap < gaps[i + 1].gap,
            );
            expect(touches).toHaveLength(3);
            expect(gaps.filter(({ time, gap }) => time > 0.76 && gap > 1e-9)).toEqual([]);
        }
    });

    it("moves smoothly, without a jump in place or angle", () => {
        const frames = dieKeyframes(throwsOf(5)[3], 1_001);
        for (let i = 1; i < frames.length; i++) {
            const [a, b] = [frames[i - 1], frames[i]];
            const moved = Math.hypot(
                b.position.x - a.position.x,
                b.position.y - a.position.y,
                b.position.z - a.position.z,
            );
            const { x, y, z, w } = b.rotation;
            expect(moved).toBeLessThan(0.05);
            expect(x * a.rotation.x + y * a.rotation.y + z * a.rotation.z + w * a.rotation.w).toBeGreaterThan(0.999);
            expect(x * x + y * y + z * z + w * w).toBeCloseTo(1, 10);
        }
    });

    it("rolls the way it travels", () => {
        const straight: DieThrow = {
            ...SETUP,
            face: 1,
            from: { x: -2, z: 0 },
            rest: { x: 0, z: 0 },
            turns: 2,
            restYaw: 0,
        };
        // Just before it stops, the top of a die moving toward +X still leans back toward -X.
        expect(rotateVector(FACE_NORMALS[1], sampleDieThrow(straight, 0.9).rotation).x).toBeLessThan(-0.05);
    });

    it("comes back from a wall without a jump, on the way it rolls", () => {
        const wallZ = -2;
        for (const from of [SETUP.from, { x: 0.5, z: -1.9 }]) {
            const dieThrow = { ...throwsOf(3)[5], from, wallZ };
            const frames = dieKeyframes(dieThrow, 2_001);
            expect(frames[0].position).toMatchObject({ x: from.x });
            expect(frames[0].position.z).toBeCloseTo(from.z, 10);
            expect(frames[2_000].position.z).toBeCloseTo(SETUP.rest.z, 10);
            expect(rotateVector(FACE_NORMALS[3], frames[2_000].rotation).y).toBeCloseTo(1, 10);
            const depths = frames.map(({ position }) => position.z);
            const farthest = Math.min(...depths);
            expect(farthest).toBeGreaterThanOrEqual(wallZ - 1e-9);
            expect(farthest).toBeLessThan(wallZ + 0.01);
            const turn = depths.indexOf(farthest);
            depths.slice(1).forEach((z, i) => {
                expect(i + 1 <= turn ? z <= depths[i] : z >= depths[i]).toBe(true);
            });
            for (let i = 1; i < frames.length; i++) {
                const [a, b] = [frames[i - 1].rotation, frames[i].rotation];
                expect(Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)).toBeGreaterThan(0.999);
            }
        }
    });

    it("can be shaken in place", () => {
        const { position, rotation } = sampleDieThrow({ ...throwsOf(2)[0], from: SETUP.rest }, 0.5);
        expect(position).toMatchObject(SETUP.rest);
        expect(Object.values(rotation).every(Number.isFinite)).toBe(true);
    });
});

describe("planning a throw", () => {
    it("gives the same tumble for the same random numbers, and never changes the face", () => {
        for (const face of DIE_FACES) {
            for (const pick of [() => 0, (max: number) => max - 1, (max: number) => Math.floor(max / 3)]) {
                const planned = planDieThrow({ ...SETUP, face }, pick);
                expect(planned).toEqual(planDieThrow({ ...SETUP, face }, pick));
                const { rotation } = sampleDieThrow(planned, 1);
                expect(rotateVector(FACE_NORMALS[face], rotation).y).toBeCloseTo(1, 10);
            }
        }
    });

    it("covers the whole throw, from first frame to rest", () => {
        const dieThrow = throwsOf(4)[0];
        const frames = dieKeyframes(dieThrow, 5);
        expect(frames.map(({ time }) => time)).toEqual([0, 0.25, 0.5, 0.75, 1]);
        expect(frames[4]).toEqual({ time: 1, ...sampleDieThrow(dieThrow, 7) });
        expect(frames[0]).toEqual({ time: 0, ...sampleDieThrow(dieThrow, -1) });
        expect(() => dieKeyframes(dieThrow, 1)).toThrow(/at least two/);
    });
});

describe("the die itself", () => {
    it("has opposite faces that add up to seven, and 1, 2, 3 counterclockwise", () => {
        for (const face of DIE_FACES) {
            const [near, far] = [FACE_NORMALS[face], FACE_NORMALS[(7 - face) as DieThrow["face"]]];
            expect([near.x + far.x, near.y + far.y, near.z + far.z]).toEqual([0, 0, 0]);
        }
        const [one, two, three] = [FACE_NORMALS[1], FACE_NORMALS[2], FACE_NORMALS[3]];
        const cross =
            one.x * (two.y * three.z - two.z * three.y) +
            one.y * (two.z * three.x - two.x * three.z) +
            one.z * (two.x * three.y - two.y * three.x);
        // Babylon's axes are left-handed, so a counterclockwise corner has a negative product.
        expect(cross).toBe(-1);
    });
});
