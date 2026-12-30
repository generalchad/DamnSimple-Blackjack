import { between, distance, dot, moved, Point, UP, wayTo } from "../../figures/Space";
import { headingVector } from "../../../casino/floor/FloorGeometry";
import { SCENE_UNITS_PER_METRE } from "../../../casino/floor/StationPlacement";
import { axesOf } from "../../figures/Skeleton";
import { CRAPS_ZONES } from "../CrapsLayout";
import { CRAPS_PLACES, inRoom, onFelt, TOSS_WAY } from "../CrapsPlaces";
import { CRAPS_SHAPE, roomToWall } from "../CrapsShape";
import { poseAtRail } from "../CrapsStance";
import { DiceArm } from "../DiceArm";
import { DIE_REACH, DIE_SIZE } from "../DiceToss";

const run = (arm: DiceArm, seconds: number): void => {
    for (let step = 0; step < Math.round(seconds * 60); step++) {
        arm.step(1 / 60);
    }
};

const PALM_WIDTHS = [0.075, 0.085, 0.09];

/** How far the hand that is drawn is from where it should be. */
function misses(place: (typeof CRAPS_PLACES)[number], arm: DiceArm, turned: number): number {
    const { places, poses } = arm;
    const { parts } = poseAtRail(place, { hands: places, poses, turned });
    const palms = parts.filter(({ shape, width }) => shape === "ball" && PALM_WIDTHS.includes(width));
    const near = (hand: Point): number =>
        Math.min(...palms.map(({ from, to }) => distance(moved(from, [from, -0.5], [to, 0.5]), hand)));
    return Math.max(near(places.left), near(places.right));
}

/** Half as wide as a die, and from its middle to the point between the two, in metres. */
const HALF_DIE = DIE_SIZE / 2 / SCENE_UNITS_PER_METRE;
const HALF_GAP = (DIE_REACH + 0.005) / SCENE_UNITS_PER_METRE;
/** Three bones of each finger, and two of the thumb. */
const FINGER_WIDTHS = [0.018, 0.017, 0.015, 0.021];

/** How far the fingertips are from the point between the dice at most, and the fingers from the nearest die. */
function fingersOf(place: (typeof CRAPS_PLACES)[number], arm: DiceArm): { tips: number; gap: number } {
    const dice = arm.dicePoint;
    const { parts } = poseAtRail(place, { hands: arm.places, poses: arm.poses, turned: 1 });
    const fingers = parts.filter(
        ({ from, isHand, width }) => isHand && FINGER_WIDTHS.includes(width) && distance(from, dice) < 0.15,
    );
    const across = arm.acrossPalm;
    const palm = wayTo(dice, arm.places.right);
    const outside = (off: Point, way: Point, middle = 0): number =>
        Math.max(0, Math.abs(dot(off, way) - middle) - HALF_DIE);
    const toDie = (point: Point): number => {
        const off = moved(point, [dice, -1]);
        return Math.min(
            ...[-1, 1].map((side) =>
                Math.hypot(outside(off, TOSS_WAY), outside(off, palm), outside(off, across, side * HALF_GAP)),
            ),
        );
    };
    const tips = fingers.filter(({ width }) => width === 0.015);
    expect(tips).toHaveLength(4);
    return {
        tips: Math.max(...tips.map(({ to }) => distance(to, dice))),
        gap: Math.min(
            ...fingers.flatMap(({ from, to, width }) =>
                [0, 0.25, 0.5, 0.75, 1].map((share) => toDie(between(from, to, share)) - width / 2),
            ),
        ),
    };
}

describe("the places round a Craps table", () => {
    it("are as many as an online table has seats", () => {
        expect(CRAPS_PLACES).toHaveLength(7);
    });

    it("keep everybody outside the rail and an elbow apart", () => {
        CRAPS_PLACES.forEach(({ place }, index) => {
            const out = Math.hypot(Math.max(0, Math.abs(place.x) - CRAPS_SHAPE.reach), place.z);
            expect(out).toBeGreaterThan(CRAPS_SHAPE.outer + 0.1);
            for (const other of CRAPS_PLACES.slice(index + 1)) {
                expect(Math.hypot(place.x - other.place.x, place.z - other.place.z)).toBeGreaterThan(0.5);
            }
        });
    });

    it("have the dice wait on the felt before them, and shaken over it", () => {
        for (const { diceHome, hold } of CRAPS_PLACES) {
            expect(roomToWall(diceHome)).toBeGreaterThan(2 * DIE_REACH);
            expect(roomToWall(onFelt(hold))).toBeGreaterThan(2 * DIE_REACH);
            expect(hold.y).toBeGreaterThan(CRAPS_SHAPE.rail);
        }
    });
});

describe("the hand that throws the dice", () => {
    it("rests on the rail, gets to the dice, lifts them, and goes back after the throw", () => {
        const [place] = CRAPS_PLACES;
        const arm = new DiceArm(place);
        const rest = arm.places.right;
        expect(rest.y).toBeGreaterThan(CRAPS_SHAPE.rail);
        arm.pickUp();
        expect(arm.hasDice).toBe(false);
        run(arm, 0.2);
        expect(arm.hasDice).toBe(true);
        run(arm, DiceArm.READY_SECONDS);
        expect(arm.isReady).toBe(true);
        expect(distance(arm.dicePoint, place.hold)).toBeCloseTo(0);
        const before = arm.dicePoint;
        arm.throw();
        expect(arm.hasDice).toBe(false);
        run(arm, 0.15);
        expect(arm.dicePoint.x).toBeGreaterThan(before.x + 0.15);
        run(arm, 1);
        expect(arm.places.right).toEqual(rest);
        expect(arm.isTurned).toBe(false);
    });

    it("moves with the player's own, and stays over the felt however far that goes", () => {
        const [place] = CRAPS_PLACES;
        const arm = new DiceArm(place);
        arm.pickUp();
        run(arm, 1);
        arm.move({ right: 0.05, away: 0.04 });
        expect(arm.dicePoint.x).toBeCloseTo(place.hold.x + 0.04);
        expect(arm.dicePoint.z).toBeCloseTo(place.hold.z - 0.05);
        for (const right of [-3, 0, 3]) {
            for (const away of [-3, 0, 3]) {
                arm.move({ right, away });
                expect(roomToWall(onFelt(arm.dicePoint))).toBeGreaterThan(2 * DIE_REACH);
            }
        }
    });

    it("reaches everything that it does, from every place", () => {
        for (const place of CRAPS_PLACES) {
            const arm = new DiceArm(place);
            expect(misses(place, arm, 0)).toBeLessThan(0.02);
            arm.pickUp();
            run(arm, 0.17);
            expect(misses(place, arm, 0.5)).toBeLessThan(0.03);
            run(arm, 1);
            expect(misses(place, arm, 1)).toBeLessThan(0.03);
            arm.throw();
            run(arm, 0.14);
            expect(misses(place, arm, 1)).toBeLessThan(0.06);
        }
    });

    it("takes the dice from above and shakes them on its palm", () => {
        const arm = new DiceArm(CRAPS_PLACES[0]);
        arm.pickUp();
        run(arm, 0.17);
        expect(arm.places.right.y).toBeGreaterThan(arm.dicePoint.y + 0.03);
        run(arm, 1);
        expect(arm.places.right.y).toBeLessThan(arm.dicePoint.y - 0.03);
    });

    it("closes its fingers round the dice, never into them, and opens them to let go", () => {
        for (const place of CRAPS_PLACES) {
            const arm = new DiceArm(place);
            arm.pickUp();
            run(arm, 0.15);
            expect(fingersOf(place, arm).tips).toBeGreaterThan(0.12);
            for (let step = 0; step < 12; step++) {
                run(arm, 1 / 60);
                expect(fingersOf(place, arm).gap).toBeGreaterThan(-0.004);
            }
            run(arm, 1);
            const held = fingersOf(place, arm);
            expect(held.tips).toBeLessThan(0.06);
            expect(held.gap).toBeGreaterThan(-0.003);
            arm.throw();
            run(arm, 0.07);
            expect(fingersOf(place, arm).tips).toBeGreaterThan(0.12);
        }
    });

    it("turns the dice over with its palm, and has the first one where a throw starts it", () => {
        const arm = new DiceArm(CRAPS_PLACES[0]);
        arm.pickUp();
        run(arm, 0.17);
        for (let step = 0; step < 15; step++) {
            run(arm, 1 / 60);
            expect(dot(arm.acrossPalm, wayTo(arm.dicePoint, arm.places.right))).toBeCloseTo(0, 6);
            expect(dot(arm.acrossPalm, TOSS_WAY)).toBeCloseTo(0, 6);
        }
        expect(arm.acrossPalm.z).toBeCloseTo(1, 6);
    });

    it("keeps both shoulders out of the player's own sight, whichever bet it reaches for", () => {
        for (const place of CRAPS_PLACES) {
            const { places, poses } = new DiceArm(place);
            const { ahead } = axesOf(headingVector(place.heading));
            const { eyes } = poseAtRail(place, { hands: places, poses, turned: 0 });
            for (const zone of CRAPS_ZONES) {
                const { parts } = poseAtRail(place, {
                    hands: { left: places.left, right: inRoom(zone) },
                    poses,
                    turned: 0,
                });
                const shoulders = parts.filter(({ shape, width }) => shape === "ball" && width === 0.108);
                expect(shoulders).toHaveLength(2);
                for (const { from } of shoulders) {
                    expect(dot(moved(from, [eyes, -1]), ahead)).toBeLessThan(0.1);
                }
            }
        }
    });

    it("is where it belongs at once for a player who asked for less motion", () => {
        const [place] = CRAPS_PLACES;
        const arm = new DiceArm(place, () => true);
        arm.pickUp();
        expect(arm.isReady).toBe(true);
        arm.throw();
        expect(arm.places.right.y).toBeGreaterThan(CRAPS_SHAPE.rail);
    });
});

describe("the middle of the felt", () => {
    it("is the same place in metres and in scene units", () => {
        const there = { x: 2.6, y: 0, z: -1.3 };
        const back = onFelt(moved(inRoom(there), [UP, 0]));
        expect(back.x).toBeCloseTo(there.x);
        expect(back.y).toBeCloseTo(0);
        expect(back.z).toBeCloseTo(there.z);
    });
});
