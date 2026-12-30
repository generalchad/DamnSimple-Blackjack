import { headingVector } from "../../../casino/floor/FloorGeometry";
import { CueTable, stanceFor } from "../CueStance";
import { FigurePose, FigureShot, FigureState, LONGEST_PULL, poseFigure } from "../FigurePose";
import { distance, moved, Point, reach } from "../../figures/Space";

const TABLE: CueTable = {
    edge: { halfLength: 1.43, halfWidth: 0.795 },
    bed: { halfLength: 1.27, halfWidth: 0.635 },
    railHeight: 0.045,
};
const CLOTH = 0.885;
const STILL = { phase: 0, share: 0, run: 0, way: { x: 0, z: 1 } };

function shotAt(x: number, z: number, turn: number, pull = 0, steepness = 0): FigureShot {
    const ball = { position: { x, z }, radius: 0.0286 };
    const way = headingVector(turn);
    return {
        table: TABLE,
        ball,
        way,
        stance: stanceFor(TABLE, ball, way, [], steepness),
        pull,
        aside: { right: 0, up: 0 },
    };
}

function stateOf(shot: FigureShot | null, lean: number): FigureState {
    const place = shot?.stance.feet ?? { x: 0, z: 1.2 };
    const heading = shot === null ? Math.PI : Math.atan2(shot.way.x, shot.way.z);
    return { place, heading, lean, stride: STILL, shot, cloth: CLOTH };
}

/** How far a point is from the middle line of the cue. */
function offCue({ cue }: FigurePose, point: Point): number {
    const behind = Math.max(
        0,
        -((point.x - cue.tip.x) * cue.way.x + (point.y - cue.tip.y) * cue.way.y + (point.z - cue.tip.z) * cue.way.z),
    );
    return distance(point, moved(cue.tip, [cue.way, -behind]));
}

const palmsOf = ({ parts }: FigurePose): Point[] =>
    parts
        .filter(({ shape, isJoint, depth }) => shape === "ball" && !isJoint && depth < 0.05)
        .map(({ from, to }) => moved(from, [from, -0.5], [to, 0.5]));

const SHOTS = [
    [0, 0.3, Math.PI],
    [0.9, -0.4, 0.4],
    [-1.2, 0, Math.PI / 2],
    [0, 0.6, Math.PI],
    [0.8, 0.58, Math.PI / 2],
] as const;

describe("reach", () => {
    it("keeps both bones as long as they are", () => {
        const { middle, end } = reach({ x: 0, y: 1, z: 0 }, { x: 0.3, y: 0.8, z: 0.2 }, 0.3, 0.33, {
            x: 0,
            y: 0,
            z: -1,
        });
        expect(distance({ x: 0, y: 1, z: 0 }, middle)).toBeCloseTo(0.3, 6);
        expect(distance(middle, end)).toBeCloseTo(0.33, 6);
        expect(distance(end, { x: 0.3, y: 0.8, z: 0.2 })).toBeLessThan(1e-6);
    });

    it("stretches toward what is out of reach, and no farther", () => {
        const { end } = reach({ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 0.3, 0.33, { x: 0, y: 1, z: 0 });
        expect(end.x).toBeCloseTo(0.63, 2);
    });
});

describe("poseFigure", () => {
    it("stands on the floor at a person's height with an upright cue in the hand", () => {
        const pose = poseFigure(stateOf(null, 0));
        const heights = pose.parts.flatMap(({ from, to }) => [from.y, to.y]);
        expect(Math.min(...heights)).toBeGreaterThan(-0.01);
        expect(Math.min(...heights)).toBeLessThan(0.06);
        expect(Math.max(...heights)).toBeGreaterThan(1.65);
        expect(Math.max(...heights)).toBeLessThan(1.85);
        expect(pose.cue.way.y).toBeGreaterThan(0.95);
        expect(Math.min(...palmsOf(pose).map((palm) => offCue(pose, palm)))).toBeLessThan(0.02);
    });

    it.each(SHOTS)("holds the cue with both hands for a ball at %f, %f", (x, z, turn) => {
        for (const pull of [0, 0.5, 1]) {
            const pose = poseFigure(stateOf(shotAt(x, z, turn, pull), 2));
            const palms = palmsOf(pose);
            expect(palms).toHaveLength(2);
            palms.forEach((palm) => expect(offCue(pose, palm)).toBeLessThan(0.075));
        }
    });

    it.each(SHOTS)("points the tip at the ball and keeps off the cloth for a ball at %f, %f", (x, z, turn) => {
        const shot = shotAt(x, z, turn);
        const pose = poseFigure(stateOf(shot, 2));
        const { tip } = pose.cue;
        expect(Math.hypot(tip.x - x, tip.z - z)).toBeCloseTo(shot.ball.radius + 0.02, 2);
        const onTable = pose.parts
            .flatMap(({ from, to }) => [from, to])
            .filter(({ x, y, z }) => Math.abs(x) < 1.27 && Math.abs(z) < 0.635 && y > 0.6);
        onTable.forEach(({ y }) => expect(y).toBeGreaterThan(CLOTH - 0.016));
    });

    it.each([0.16, 0.32, 0.51, 0.73, 1])(
        "holds a cue that rises %f for each metre, with the tip at the ball",
        (slope) => {
            for (const [x, z, turn] of [SHOTS[0], SHOTS[3]]) {
                const shot = shotAt(x, z, turn, 0, slope);
                const pose = poseFigure(stateOf(shot, 2));
                const { tip, way } = pose.cue;
                expect(-way.y / Math.hypot(way.x, way.z)).toBeCloseTo(shot.stance.slope, 2);
                expect(distance(tip, { x, y: CLOTH + shot.ball.radius, z })).toBeCloseTo(shot.ball.radius + 0.02, 2);
                const palms = palmsOf(pose);
                expect(palms).toHaveLength(2);
                palms.forEach((palm) => {
                    expect(offCue(pose, palm)).toBeLessThan(0.075);
                    expect(palm.y).toBeGreaterThan(CLOTH);
                });
            }
        },
    );

    it("pulls the cue back with the hand", () => {
        const [still, back] = [0, 1].map((pull) => poseFigure(stateOf(shotAt(0, 0.3, Math.PI, pull), 2)));
        expect(back.cue.tip.z - still.cue.tip.z).toBeCloseTo(LONGEST_PULL, 2);
    });

    it("lays a longer cue on a rest for a ball that is far away", () => {
        const shot = shotAt(0.7, 0, Math.PI / 2);
        expect(shot.stance.needsRest).toBe(true);
        const pose = poseFigure(stateOf(shot, 2));
        expect(pose.rest).not.toBeNull();
        expect(pose.cue.length).toBeGreaterThan(1.8);
        palmsOf(pose).forEach((palm) => expect(palm.y).toBeGreaterThan(CLOTH));
    });

    it("moves from one posture to the next without a jump", () => {
        for (const shot of [shotAt(0, 0.3, Math.PI), shotAt(0.7, 0, Math.PI / 2)]) {
            let last: FigurePose | null = null;
            for (let lean = 0; lean <= 2; lean += 0.01) {
                const pose = poseFigure(stateOf(shot, lean));
                if (last !== null) {
                    expect(distance(pose.eyes, last.eyes)).toBeLessThan(0.05);
                    expect(distance(pose.cue.tip, last.cue.tip)).toBeLessThan(0.1);
                }
                last = pose;
            }
        }
    });
});
