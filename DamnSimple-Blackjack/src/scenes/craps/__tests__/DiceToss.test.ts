import { DIE_FACES } from "../../../core/dice/Dice";
import { DiePose, FACE_NORMALS, rotateVector, Vector } from "../../../core/dice/DiceMotion";
import { FARTHEST_TOSS_DIRECTION, HARDEST_TOSS, Toss } from "../../../core/dice/Toss";
import { CRAPS_ZONES, LANDING } from "../CrapsLayout";
import { CRAPS_PLACES, onFelt } from "../CrapsPlaces";
import { roomToWall } from "../CrapsShape";
import { dicePlaces, DIE_REACH, heldDice, planToss, sampleToss } from "../DiceToss";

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
const HANDS = CRAPS_PLACES.map(({ hold }) => onFelt(hold));
const FIRST_HAND = HANDS[0];

const distanceBetween = ({ position: a }: DiePose, { position: b }: DiePose): number =>
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const steps = (count: number): number[] => Array.from({ length: count + 1 }, (_, step) => step / count);

describe("two dice on their way down the table", () => {
    it("never touch each other or go through a wall, whoever throws them and however", () => {
        const problems: string[] = [];
        for (const toss of TOSSES) {
            HANDS.forEach((hand, place) => {
                const plan = planToss([1, 6], toss, hand, randomNumbers(17 + place));
                for (const share of steps(60)) {
                    const [one, other] = sampleToss(plan, share);
                    const isInside = [one, other].every(({ position }) => roomToWall(position) >= DIE_REACH - 1e-9);
                    if (distanceBetween(one, other) < 2 * DIE_REACH || !isInside) {
                        problems.push(`${JSON.stringify(toss)} from place ${place} at ${share}`);
                    }
                }
            });
        }
        expect(problems).toEqual([]);
    });

    it("always show the numbers they were given", () => {
        for (const toss of TOSSES) {
            for (const face of DIE_FACES) {
                const faces = [face, DIE_FACES[(face * 2) % 6]] as const;
                const poses = sampleToss(planToss(faces, toss, FIRST_HAND, randomNumbers(face)), 1);
                faces.forEach((number, index) => {
                    expect(rotateVector(FACE_NORMALS[number], poses[index].rotation).y).toBeCloseTo(1, 6);
                });
            }
        }
    });

    it("start in the hand, and fly over the bets before they touch the felt", () => {
        for (const toss of TOSSES) {
            for (const hand of HANDS) {
                const plan = planToss([2, 5], toss, hand, randomNumbers(5));
                const [one, other] = sampleToss(plan, 0).map(({ position }) => position);
                expect((one.z + other.z) / 2).toBeCloseTo(hand.z);
                expect([one.x, other.x]).toEqual([hand.x, hand.x].map((x) => expect.closeTo(x)));
                const touch = steps(200)
                    .map((share) => sampleToss(plan, share)[0].position)
                    .find(({ y }) => y < DIE_REACH + 0.01)!;
                expect(touch.x).toBeGreaterThan(Math.min(3.4, hand.x));
            }
        }
    });

    it("rest at the end of the table, clear of every spot that holds chips", () => {
        const zonesEnd = Math.max(...CRAPS_ZONES.map(({ x, width }) => x + width / 2));
        for (const toss of TOSSES) {
            for (let seed = 1; seed < 12; seed++) {
                for (const { position } of sampleToss(planToss([3, 4], toss, FIRST_HAND, randomNumbers(seed)), 1)) {
                    expect(position.x - DIE_REACH).toBeGreaterThan(zonesEnd);
                    expect(Math.abs(position.x - LANDING.x)).toBeLessThan(LANDING.width / 2);
                    expect(Math.abs(position.z - LANDING.z)).toBeLessThan(LANDING.depth / 2);
                }
            }
        }
    });

    it("rest in the same place whichever hand throws them", () => {
        for (const toss of TOSSES) {
            const [first, ...others] = HANDS.map((hand) =>
                sampleToss(planToss([3, 4], toss, hand, randomNumbers(9)), 1),
            );
            for (const poses of others) {
                poses.forEach(({ position }, die) => {
                    expect(position.x).toBeCloseTo(first[die].position.x, 6);
                    expect(position.z).toBeCloseTo(first[die].position.z, 6);
                });
            }
        }
    });

    it("reach the wall only when thrown hard, and then come back further the harder it was", () => {
        const all = [1, 2, 3, 4, 5].map((strength) => {
            const plan = planToss([2, 5], { direction: 0, strength }, FIRST_HAND, () => 100);
            const ways = steps(200).map((share) => sampleToss(plan, share)[0].position);
            return {
                seconds: plan.seconds,
                nearest: Math.min(...ways.map(roomToWall)),
                rest: ways[200].x,
            };
        });
        expect(all.map(({ nearest }) => nearest < DIE_REACH + 0.1)).toEqual([false, false, true, true, true]);
        expect(all[3].rest).toBeLessThan(all[2].rest);
        expect(all[4].rest).toBeLessThan(all[3].rest);
        all.slice(1).forEach(({ seconds }, index) => expect(seconds).toBeGreaterThan(all[index].seconds));
    });

    it("go to the side they were thrown to", () => {
        const middle = (direction: number) => {
            const poses = sampleToss(
                planToss([3, 3], { direction, strength: 4 }, FIRST_HAND, () => 100),
                1,
            );
            return (poses[0].position.z + poses[1].position.z) / 2;
        };
        // For somebody who looks down the table, their right is away from the player's side.
        expect(middle(4)).toBeLessThan(middle(0));
        expect(middle(0)).toBeLessThan(middle(-4));
    });
});

describe("dice in the hand", () => {
    const MIDDLE: Vector = { x: 1, y: 1.4, z: 2 };

    it("rattle as it moves, without touching, and hold still with it", () => {
        const at = (shaken: number) => heldDice(MIDDLE, shaken, { x: 0, y: 0, z: 1 });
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

    it("lie side by side before a throw", () => {
        const [left, right] = dicePlaces({ x: 0, z: 1 });
        expect(left.x - right.x).toBeGreaterThan(2 * DIE_REACH);
    });
});
