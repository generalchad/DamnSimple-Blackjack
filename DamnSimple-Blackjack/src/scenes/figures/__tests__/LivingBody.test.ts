import { headingVector } from "../../../casino/floor/FloorGeometry";
import { BodyGoal, BodyMoment, LivingBody } from "../LivingBody";
import { sketchSitting } from "../Sitting";
import { buildFigure, FigureHands, LEG, hipJoints } from "../Skeleton";
import { distance, Point, UP } from "../Space";
import { sketchStanding } from "../Walk";

const FRAME = 1 / 60;
const OPEN: FigureHands = { left: { kind: "open" }, right: { kind: "open" } };

interface Spot {
    readonly x: number;
    readonly z: number;
    readonly heading: number;
}

interface Seen extends BodyMoment {
    readonly place: Spot;
}

function standing({ x, z, heading }: Spot): BodyGoal {
    const place = { x, z };
    return { place, heading, sketch: sketchStanding(place, heading), hands: OPEN, isSeated: false };
}

/** Shows a body from the start, with where it is told to be at each moment. */
function watch(seconds: number, placeAt: (time: number) => Spot, body = new LivingBody(), frame = FRAME): Seen[] {
    return Array.from({ length: Math.round(seconds / frame) }, (_, index) => {
        const place = placeAt(index * frame);
        return { place, ...body.step(index === 0 ? 0 : frame, standing(place)) };
    });
}

/** A walk straight ahead that gathers speed, goes on for a while, and stops. */
function walkTo(speed: number, going: number) {
    const push = 6.5;
    const ramp = speed / push;
    const far = (time: number): number => {
        const [start, stop] = [Math.min(time, ramp), Math.max(0, Math.min(time - going, ramp))];
        const even = Math.max(0, Math.min(time, going) - ramp);
        return (push * start ** 2) / 2 + speed * even + (stop > 0 ? speed * stop - (push * stop ** 2) / 2 : 0);
    };
    return (time: number): Spot => ({ x: 0, z: far(time), heading: 0 });
}

const feetOf = ({ sketch }: Seen): Point[] => [sketch.leftFoot, sketch.rightFoot];
const isDown = (foot: Point, before: Point): boolean => foot.y < 0.0851 && before.y < 0.0851;

describe("a body on its feet", () => {
    it.each([0.7, 1.4, 2.2, 3.2, 4.4])("keeps each foot where it is on the floor at %d metres a second", (speed) => {
        for (const frame of [FRAME, 1 / 20]) {
            const seen = watch(4, walkTo(speed, 3), undefined, frame);
            let planted = 0;
            for (let index = 1; index < seen.length; index++) {
                feetOf(seen[index]).forEach((foot, side) => {
                    const before = feetOf(seen[index - 1])[side];
                    if (isDown(foot, before)) {
                        planted += 1;
                        expect(Math.hypot(foot.x - before.x, foot.z - before.z)).toBeLessThan(
                            frame === FRAME ? 1e-3 : 0.02,
                        );
                    }
                });
            }
            expect(planted).toBeGreaterThan(10);
        }
    });

    it.each([0.7, 1.4, 2.2, 3.2, 4.4])("steps with one foot and then the other at %d metres a second", (speed) => {
        const steps: number[] = [];
        const seen = watch(4, walkTo(speed, 3));
        for (let index = 1; index < seen.length; index++) {
            feetOf(seen[index]).forEach(({ y }, side) => {
                if (y < 0.0851 && feetOf(seen[index - 1])[side].y > 0.0851) steps.push(side);
            });
        }
        for (let step = 1; step < steps.length - 2; step++) {
            expect(steps[step]).not.toBe(steps[step - 1]);
        }
    });

    it.each([0.7, 1.4, 2.2, 3.2, 4.4])("never asks a leg to be longer than it is at %d metres a second", (speed) => {
        for (const { heading, sketch, place } of watch(4, walkTo(speed, 3))) {
            hipJoints(sketch.hips, heading).forEach((hip, side) => {
                expect(distance(hip, feetOf({ heading, sketch, place })[side])).toBeLessThan(LEG + 1e-6);
            });
            expect(sketch.hips.y).toBeGreaterThan(0.78);
        }
    });

    it("leans into a start, away from a stop, and is upright in the end", () => {
        const seen = watch(6, walkTo(3.2, 2));
        const leanAt = (seconds: number): number => {
            const { sketch } = seen[Math.round(seconds / FRAME)];
            return sketch.chest.z - sketch.hips.z;
        };
        const still = leanAt(0);
        expect(leanAt(0.35)).toBeGreaterThan(still + 0.05);
        expect(leanAt(2.35)).toBeLessThan(leanAt(1.8) - 0.04);
        expect(Math.abs(leanAt(5.9) - still)).toBeLessThan(0.01);
    });

    it("stands with its feet side by side soon after it stops", () => {
        const [left, right] = feetOf(watch(5, walkTo(3.2, 2)).at(-1)!);
        expect(Math.abs(left.z - right.z)).toBeLessThan(0.05);
        expect(Math.abs(left.x - right.x)).toBeGreaterThan(0.12);
    });

    it("turns its eyes first, then its hips, and steps round with its feet", () => {
        const turn = (time: number): Spot => ({ x: 0, z: 0, heading: Math.min(1.5, Math.max(0, time - 1) * 6) });
        const seen = watch(4, turn);
        const early = seen[Math.round(1.25 / FRAME)];
        expect(early.heading).toBeLessThan(early.place.heading - 0.3);
        expect(early.place.heading - early.heading).toBeLessThan(0.75);
        const last = seen.at(-1)!;
        expect(last.heading).toBeCloseTo(1.5, 1);
        const { leftSole } = last.sketch;
        expect(leftSole!.x).toBeGreaterThan(0.9);
        // One foot at a time, so that it could stand.
        expect(seen.every((moment) => feetOf(moment).some(({ y }) => y < 0.09))).toBe(true);
    });

    it("does not cross its legs when it goes sideways", () => {
        for (const way of [1, -1]) {
            const seen = watch(3, (time) => ({ x: way * time * 1.5, z: 0, heading: 0 }));
            for (const { sketch, heading } of seen.slice(20)) {
                const right = headingVector(heading + Math.PI / 2);
                const apart = [sketch.rightFoot.x - sketch.leftFoot.x, sketch.rightFoot.z - sketch.leftFoot.z];
                expect(apart[0] * right.x + apart[1] * right.z).toBeGreaterThan(-0.05);
            }
        }
    });

    it.each([
        ["right", 1, 0, 1],
        ["left", -1, 0, -1],
        ["ahead", 0, 1, 0],
        ["back", 0, -1, 0],
        ["back and right", 1, -1, -1],
    ])("turns its hips into a walk to the %s, and back when it stands", (_, x, z, turn) => {
        const far = (time: number): number => Math.min(time, 2) * 1.5;
        const seen = watch(4, (time) => ({ x: x * far(time), z: z * far(time), heading: 0 }));
        const { heading } = seen[100];
        expect(Math.abs(heading)).toBeLessThan(0.75);
        expect(Math.abs(heading) > 0.5 ? Math.sign(heading) : 0).toBe(turn);
        expect(seen.at(-1)!.heading).toBeCloseTo(0, 2);
    });

    it("swings each arm against the leg on its side, and lets it come to rest", () => {
        const seen = watch(6, walkTo(1.6, 3));
        const steady = seen.slice(60, 170);
        const against = steady.filter(({ sketch }) => {
            const legs = sketch.leftFoot.z - sketch.rightFoot.z;
            return (sketch.leftHand.z - sketch.rightHand.z) * legs < 0;
        });
        expect(against.length / steady.length).toBeGreaterThan(0.7);
        const { sketch } = seen.at(-1)!;
        expect(Math.abs(sketch.leftHand.z - sketch.rightHand.z)).toBeLessThan(0.02);
    });

    it("moves nothing in jumps, whatever its owner does", () => {
        const wild = (time: number): Spot => ({
            x: Math.sin(time * 1.3) * 1.2,
            z: Math.cos(time * 1.9),
            heading: Math.sin(time * 2.4) * 2,
        });
        const seen = watch(12, wild);
        for (let index = 1; index < seen.length; index++) {
            const [now, before] = [seen[index].sketch, seen[index - 1].sketch];
            for (const joint of ["hips", "chest", "head", "leftHand", "rightHand"] as const) {
                expect(distance(now[joint], before[joint])).toBeLessThan(0.16);
            }
            for (const foot of ["leftFoot", "rightFoot"] as const) {
                expect(distance(now[foot], before[foot])).toBeLessThan(0.2);
            }
            expect(now.leftFoot.y).toBeGreaterThan(0.08);
        }
    });

    it("breathes, and is otherwise at rest", () => {
        const body = new LivingBody();
        const seen = watch(9, () => ({ x: 0, z: 0, heading: 0 }), body);
        expect(body.isAtRest).toBe(true);
        const heights = seen.slice(120).map(({ sketch }) => sketch.chest.y);
        expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.003);
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.03);
        expect(feetOf(seen.at(-1)!)).toEqual(feetOf(seen[120]));
    });

    it("does what it is told at once for somebody who asked for less motion", () => {
        const goal = standing({ x: 0, z: 0.05, heading: 1 });
        const body = new LivingBody(() => true);
        body.step(FRAME, standing({ x: 0, z: 0, heading: 0 }));
        expect(body.step(FRAME, goal)).toEqual({ heading: 1, sketch: goal.sketch });
    });

    it("begins anew after a trip by the floor map, and after a time in a hidden tab", () => {
        const body = new LivingBody();
        body.step(0, standing({ x: 0, z: 0, heading: 0 }));
        const far = standing({ x: 9, z: 4, heading: 2 });
        expect(body.step(FRAME, far).sketch).toEqual(far.sketch);
        const near = standing({ x: 9.3, z: 4, heading: 2 });
        expect(body.step(2, near).sketch).toEqual(near.sketch);
    });
});

describe("hands", () => {
    const place = { x: 0, z: 0 };
    const target: Point = { x: 0.25, y: 1.2, z: 0.4 };
    const holding: BodyGoal = {
        ...standing({ x: 0, z: 0, heading: 0 }),
        sketch: { ...sketchStanding(place, 0), rightHand: target },
        hands: { left: { kind: "open" }, right: { kind: "grip", along: UP } },
    };

    it("reach for what they take without a jump, and then hold it exactly", () => {
        const body = new LivingBody();
        let last = body.step(0, standing({ x: 0, z: 0, heading: 0 })).sketch.rightHand;
        for (let frame = 0; frame < 60; frame++) {
            const hand = body.step(FRAME, holding).sketch.rightHand;
            expect(distance(hand, last)).toBeLessThan(0.09);
            last = hand;
        }
        expect(distance(last, target)).toBeLessThan(1e-3);
    });

    it("swing down again when they let go", () => {
        const body = new LivingBody();
        body.step(0, standing({ x: 0, z: 0, heading: 0 }));
        for (let frame = 0; frame < 60; frame++) body.step(FRAME, holding);
        const rest = sketchStanding(place, 0).rightHand;
        const way = Array.from({ length: 120 }, () =>
            distance(body.step(FRAME, standing({ x: 0, z: 0, heading: 0 })).sketch.rightHand, target),
        );
        expect(way[0]).toBeLessThan(0.05);
        expect(way.at(-1)).toBeCloseTo(distance(rest, target), 1);
        expect(Math.max(...way)).toBeGreaterThan(way.at(-1)! + 0.005);
    });
});

it("follows a hand with its chest while it sits, with its feet where they were", () => {
    const place = { x: 0, z: 0 };
    const seated = (right: Point): BodyGoal => ({
        place,
        heading: 0,
        sketch: sketchSitting(place, 0, { left: { x: -0.2, y: 0.95, z: 0.3 }, right }),
        hands: { left: { kind: "flat", way: headingVector(0) }, right: { kind: "flat", way: headingVector(0) } },
        isSeated: true,
    });
    const body = new LivingBody();
    const near = seated({ x: 0.2, y: 0.95, z: 0.3 });
    body.step(0, near);
    const far = seated({ x: 0.2, y: 0.95, z: 0.85 });
    const first = body.step(FRAME, far).sketch;
    expect(first.chest.z).toBeLessThan(far.sketch.chest.z - 0.05);
    let last = first;
    for (let frame = 0; frame < 90; frame++) last = body.step(FRAME, far).sketch;
    expect(last.chest.z).toBeCloseTo(far.sketch.chest.z, 1);
    expect(last.leftFoot).toEqual(far.sketch.leftFoot);
    expect(buildFigure(last, 0, near.hands).parts.length).toBeGreaterThan(20);
});
