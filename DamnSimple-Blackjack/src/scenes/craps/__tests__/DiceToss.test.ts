import { DIE_FACES } from "../../../core/dice/Dice";
import { DiePose, FACE_NORMALS, rotateVector, sampleDieThrow } from "../../../core/dice/DiceMotion";
import { FARTHEST_TOSS_DIRECTION, HARDEST_TOSS, Toss } from "../../../core/dice/Toss";
import { CRAPS_ZONES, DICE_WALL, LANE } from "../CrapsLayout";
import { DICE_HOME, dicePlaces, DIE_REACH, heldDice, keepHandOverLane, planToss } from "../DiceToss";

function randomNumbers(seed: number): (max: number) => number {
    let state = seed;
    return (max) => (state = (state * 48_271) % 2_147_483_647) % max;
}

const TOSSES: Toss[] = Array.from({ length: 2 * FARTHEST_TOSS_DIRECTION + 1 }, (_, turn) =>
    Array.from({ length: HARDEST_TOSS }, (__, level) => ({
        direction: turn - FARTHEST_TOSS_DIRECTION,
        strength: level + 1,
    })),
).flat();
const HANDS = [DICE_HOME, { x: 20, z: -20 }, { x: -20, z: 20 }, { x: LANE.x, z: 0.4 }];

const distanceBetween = ({ position: a }: DiePose, { position: b }: DiePose): number =>
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const isInLane = ({ position: { x, z } }: DiePose): boolean =>
    Math.abs(x - LANE.x) <= LANE.width / 2 - DIE_REACH + 1e-9 &&
    z >= LANE.z - LANE.depth / 2 + DICE_WALL.thickness + DIE_REACH - 1e-9 &&
    z <= LANE.z + LANE.depth / 2 - DIE_REACH + 1e-9;

describe("two dice on their way down the lane", () => {
    it("never touch each other or leave the lane, whoever throws them and however", () => {
        const problems: string[] = [];
        for (const toss of TOSSES) {
            HANDS.forEach((hand, index) => {
                const { dice } = planToss([1, 6], toss, hand, randomNumbers(17 + index));
                for (let step = 0; step <= 60; step++) {
                    const poses = dice.map((die) => sampleDieThrow(die, step / 60));
                    if (distanceBetween(poses[0], poses[1]) < 2 * DIE_REACH || !poses.every(isInLane)) {
                        problems.push(`${JSON.stringify(toss)} from hand ${index} at ${step}`);
                    }
                }
            });
        }
        expect(problems).toEqual([]);
    });

    it("always show the numbers they were given", () => {
        for (const toss of TOSSES) {
            for (const face of DIE_FACES) {
                const other = DIE_FACES[(face * 2) % 6];
                const { dice } = planToss([face, other], toss, DICE_HOME, randomNumbers(face));
                [face, other].forEach((number, index) => {
                    const { rotation } = sampleDieThrow(dice[index], 1);
                    expect(rotateVector(FACE_NORMALS[number], rotation).y).toBeCloseTo(1, 6);
                });
            }
        }
    });

    it("reach the wall only when thrown hard, and then come back further the harder it was", () => {
        const farthest = (strength: number) => {
            const { dice, seconds } = planToss([2, 5], { direction: 0, strength }, DICE_HOME, () => 100);
            const depths = Array.from({ length: 101 }, (_, i) => sampleDieThrow(dice[0], i / 100).position.z);
            return { seconds, closest: Math.min(...depths), rest: depths[100] };
        };
        const wall = LANE.z - LANE.depth / 2 + DICE_WALL.thickness + DIE_REACH;
        const all = [1, 2, 3, 4, 5].map(farthest);
        expect(all.map(({ closest }) => closest < wall + 0.05)).toEqual([false, false, true, true, true]);
        expect(all[3].rest).toBeGreaterThan(all[2].rest);
        expect(all[4].rest).toBeGreaterThan(all[3].rest);
        all.slice(1).forEach(({ seconds }, index) => expect(seconds).toBeGreaterThan(all[index].seconds));
    });

    it("go to the side they were thrown to", () => {
        const middle = (direction: number) => {
            const { dice } = planToss([3, 3], { direction, strength: 4 }, DICE_HOME, () => 100);
            return (dice[0].rest.x + dice[1].rest.x) / 2;
        };
        // The player's right is toward -X.
        expect(middle(4)).toBeLessThan(middle(0));
        expect(middle(0)).toBeLessThan(middle(-4));
    });

    it("rest clear of every spot that holds chips", () => {
        const laneLeft = LANE.x + LANE.width / 2;
        expect(Math.min(...CRAPS_ZONES.map(({ x, width }) => x - width / 2))).toBeGreaterThan(laneLeft);
    });
});

describe("dice in the hand", () => {
    it("follow the hand, but only over the lane", () => {
        expect(keepHandOverLane(DICE_HOME)).toEqual(DICE_HOME);
        const [first, second] = heldDice({ x: 100, z: -100 }, 3);
        expect(first.position.x).toBeGreaterThan(second.position.x);
        expect([first, second].every(isInLane)).toBe(true);
        expect(first.position.y).toBeGreaterThan(DIE_REACH);
    });

    it("rattle as it moves, without touching, and hold still with it", () => {
        const at = (shaken: number) => heldDice(DICE_HOME, shaken);
        expect(at(2)).toEqual(at(2));
        expect(at(2.5)[0].rotation).not.toEqual(at(2)[0].rotation);
        expect(at(2.5)[0].rotation).not.toEqual(at(2.5)[1].rotation);
        for (let shaken = 0; shaken < 10; shaken += 0.3) {
            const [a, b] = at(shaken);
            expect(distanceBetween(a, b)).toBeGreaterThan(2 * DIE_REACH);
            const { x, y, z, w } = a.rotation;
            expect(x * x + y * y + z * z + w * w).toBeCloseTo(1, 10);
        }
    });

    it("lie side by side before the first throw", () => {
        const [left, right] = dicePlaces(DICE_HOME);
        expect(left.x - right.x).toBeGreaterThan(2 * DIE_REACH);
    });
});
