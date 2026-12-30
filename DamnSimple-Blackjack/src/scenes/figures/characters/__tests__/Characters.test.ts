import { CHARACTER_IDS } from "../../../../casino/cast/Cast";
import { sketchSitting, STOOL_HEIGHT } from "../../Sitting";
import { buildFigure, FigureHands, Figure } from "../../Skeleton";
import { distance, dot, moved, Point } from "../../Space";
import { sketchStanding } from "../../Walk";
import { besideBone, placeBones, writeBones } from "../BoneFrames";
import { BONES, REST } from "../CharacterBones";
import type { Character } from "../Character";
import { buildOf, findCharacter } from "../Characters";
import { Smoke } from "../Smoke";

const OPEN: FigureHands = { left: { kind: "open" }, right: { kind: "open" } };
const characters = CHARACTER_IDS.map(findCharacter).filter((character): character is Character => character !== null);
const models = characters.map((character) => ({ id: character.id, character, model: character.build() }));

function standing(character: Character | null): Figure {
    return buildFigure({ ...sketchStanding({ x: 1, z: 2 }, 0.7), build: buildOf(character) }, 0.7, OPEN);
}

/** Every corner of a character's model, bent round the bones of a figure, in metres. */
function bend({ model }: (typeof models)[number], figure: Figure, isSeenFromInside = false): Point[] {
    const { positions, boneIndices, boneShares } = model.data;
    const matrices = new Float32Array(BONES.length * 16);
    writeBones(placeBones(figure.frame, isSeenFromInside), 1, matrices);
    return Array.from({ length: positions.length / 3 }, (_, corner) => {
        const from = positions.slice(corner * 3, corner * 3 + 3);
        const to = [0, 0, 0];
        for (let slot = corner * 4; slot < corner * 4 + 4; slot++) {
            const at = boneIndices[slot] * 16;
            for (let axis = 0; axis < 3; axis++) {
                to[axis] +=
                    boneShares[slot] *
                    (from[0] * matrices[at + axis] +
                        from[1] * matrices[at + 4 + axis] +
                        from[2] * matrices[at + 8 + axis] +
                        matrices[at + 12 + axis]);
            }
        }
        return { x: to[0], y: to[1], z: to[2] };
    });
}

describe.each(models)("$id", (entry) => {
    const { character, model } = entry;

    it("is made of sound triangles, whose corners hang from bones", () => {
        const { positions, normals, uvs, indices, boneIndices, boneShares } = model.data;
        const corners = positions.length / 3;
        expect([normals.length / 3, uvs.length / 2, boneIndices.length / 4, boneShares.length / 4]).toEqual(
            Array.from({ length: 4 }, () => corners),
        );
        expect(indices.length / 3).toBeLessThan(4_500);
        expect(Math.max(...indices)).toBeLessThan(corners);
        expect([...positions, ...normals, ...uvs].every(Number.isFinite)).toBe(true);
        expect(uvs.every((at) => at >= -1e-9 && at <= 1 + 1e-9)).toBe(true);
        const loose = Array.from({ length: corners }, (_, corner) => {
            const [a, b, c, d] = boneShares.slice(corner * 4, corner * 4 + 4);
            return Math.abs(a + b + c + d - 1);
        });
        expect(Math.max(...loose)).toBeLessThan(1e-6);
    });

    it("is as tall as it should be, and stands on the floor", () => {
        const heights = bend(entry, standing(character)).map(({ y }) => y);
        expect(Math.min(...heights)).toBeGreaterThan(-0.012);
        expect(Math.min(...heights)).toBeLessThan(0.02);
        // Hair comes on top.
        expect(Math.max(...heights)).toBeGreaterThan(character.height - 0.03);
        expect(Math.max(...heights)).toBeLessThan(character.height + 0.12);
    });

    it("sits on the same stool as everybody else", () => {
        const place = { x: 0, z: 0 };
        const hands = { left: { x: -0.2, y: 0.95, z: 0.4 }, right: { x: 0.2, y: 0.95, z: 0.4 } };
        const flat = { kind: "flat", way: { x: 0, z: 1 } } as const;
        const sketch = { ...sketchSitting(place, 0, hands), build: buildOf(character) };
        const { frame } = buildFigure(sketch, 0, { left: flat, right: flat });
        expect(frame.hips.y - STOOL_HEIGHT).toBeCloseTo(0.09, 2);
        // Their hands are where the table needs them, however long their arms are.
        expect(distance(frame.arms.left.end, hands.left)).toBeLessThan(0.02);
        expect(distance(frame.arms.right.end, hands.right)).toBeLessThan(0.02);
    });

    it("leaves nothing before its own eyes, and shows its feet", () => {
        const figure = standing(character);
        const seen = bend(entry, figure, true);
        expect(Math.min(...seen.map((corner) => distance(corner, figure.eyes)))).toBeGreaterThan(0.22);
        expect(seen.filter(({ y }) => y < 0.05).length).toBeGreaterThan(20);
    });
});

describe("the bones of a character", () => {
    it("keep the model as it was made for a figure in the same pose", () => {
        const limb = (...names: (keyof typeof REST)[]) => {
            const [root, middle, end] = names.map((name) => REST[name]);
            return { root, middle, end };
        };
        const sole = { x: 0, y: 0, z: 1 };
        const hand = (elbow: Point): Point => moved(elbow, [{ x: 0, y: -1, z: 0 }, 0.33]);
        const arm = (side: "left" | "right") => ({
            root: REST[`${side}UpperArm`],
            middle: REST[`${side}LowerArm`],
            end: hand(REST[`${side}LowerArm`]),
            isNearEyes: false,
        });
        const right = { x: 1, y: 0, z: 0 };
        const places = placeBones(
            {
                size: 1,
                hips: REST.pelvis,
                chest: REST.chest,
                pelvis: right,
                shoulders: right,
                head: { at: REST.head, up: { x: 0, y: 1, z: 0 }, right },
                arms: { left: arm("left"), right: arm("right") },
                legs: {
                    left: { ...limb("leftThigh", "leftShin", "leftFoot"), sole },
                    right: { ...limb("rightThigh", "rightShin", "rightFoot"), sole },
                },
            },
            false,
        );
        const matrices = new Float32Array(BONES.length * 16);
        writeBones(places, 1, matrices);
        BONES.forEach((bone, index) => {
            const matrix = [...matrices.slice(index * 16, index * 16 + 16)];
            const still = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
            expect(Math.max(...still.map((value, at) => Math.abs(matrix[at] - value)))).toBeLessThan(1e-6);
            expect(distance(besideBone(places[bone], { x: 0, y: 0, z: 0 }), REST[bone])).toBeLessThan(1e-9);
        });
    });

    it("turn without being squeezed, however the arms go", () => {
        for (const y of [-0.4, 0, 0.3, 0.56]) {
            const sketch = sketchStanding({ x: 0, z: 0 }, 0);
            const reaching = { ...sketch, rightHand: moved(sketch.chest, [{ x: 0.35, y, z: 0.2 }, 1]) };
            const pointing = { ...OPEN, right: { kind: "point", way: { x: 0, y: 1, z: 0 } } as const };
            const { rightUpperArm, rightLowerArm } = placeBones(buildFigure(reaching, 0, pointing).frame, false);
            for (const { right, up, ahead } of [rightUpperArm, rightLowerArm]) {
                expect(Math.abs(dot(right, up)) + Math.abs(dot(right, ahead)) + Math.abs(dot(up, ahead))).toBeLessThan(
                    1e-6,
                );
                expect(Math.hypot(right.x, right.y, right.z)).toBeCloseTo(1, 6);
            }
        }
    });
});

describe("smoke", () => {
    it("rises from where it was let go, and is gone after a while", () => {
        const smoke = new Smoke();
        const from = { x: 1, y: 1.5, z: 0 };
        let puffs = smoke.step(0, from);
        for (let frame = 0; frame < 300; frame++) {
            puffs = smoke.step(1 / 60, from);
        }
        const count = puffs.length;
        expect(count).toBeGreaterThan(20);
        expect(count).toBeLessThan(80);
        expect(Math.max(...puffs.map(({ at }) => at.y))).toBeGreaterThan(1.8);
        expect(puffs.every(({ thickness }) => thickness >= 0 && thickness < 0.3)).toBe(true);
        // After a time in a hidden tab, it begins anew.
        expect(smoke.step(5, from)).toHaveLength(1);
    });
});
