import { CASINO_FLOOR } from "../../floor/CasinoFloor";
import { distanceBetween, headingVector } from "../../floor/FloorGeometry";
import { FloorLayout } from "../../floor/FloorLayout";
import { canStandAt } from "../../floor/FloorMovement";
import { ENCLOSURE_HEIGHTS } from "../../floor/CasinoMap";
import { seenThrough } from "../../floor/FloorTap";
import { EditorEyes, EyeInput, EyeMode } from "../EditorEyes";

const STILL: EyeInput = { forward: 0, sideways: 0, turn: 0, rise: 0, isRunning: false };
const TABLE = CASINO_FLOOR.stations.find(({ id }) => id === "blackjack-2")!;

function eyesIn(mode: EyeMode): EditorEyes {
    const eyes = new EditorEyes(CASINO_FLOOR, 1.6);
    eyes.setMode(mode);
    return eyes;
}

describe("the editor's eyes", () => {
    it("begin where players come in, and stay there when they take off", () => {
        const eyes = eyesIn("walk");
        const { view } = eyes;
        expect([view.position, view.height]).toEqual([CASINO_FLOOR.spawn.position, 1.6]);
        eyes.setMode("fly");
        expect(eyes.view).toEqual(view);
    });

    it("bump into walls on foot and fly over them", () => {
        const [walking, flying] = (["walk", "fly"] as const).map((mode) => {
            const eyes = eyesIn(mode);
            for (let step = 0; step < 100; step++) {
                eyes.step(0.1, { ...STILL, forward: -1 });
            }
            return eyes.view.position;
        });
        expect(canStandAt(CASINO_FLOOR, walking)).toBe(true);
        expect(canStandAt(CASINO_FLOOR, flying)).toBe(false);
    });

    it("rise, sink and dive, but not through the floor", () => {
        const eyes = eyesIn("fly");
        eyes.step(1, { ...STILL, rise: 1 });
        const { height } = eyes.view;
        expect(height).toBeGreaterThan(ENCLOSURE_HEIGHTS.walls);
        eyes.look(0, 1);
        eyes.step(0.2, { ...STILL, forward: 1 });
        expect(eyes.view.height).toBeLessThan(height);
        eyes.step(100, { ...STILL, rise: -1 });
        expect(eyes.view.height).toBeGreaterThan(0);
    });

    it("land on the floor when they stop flying outside", () => {
        const eyes = eyesIn("fly");
        eyes.goTo({ x: 100, z: 100 });
        eyes.setMode("walk");
        expect(canStandAt(CASINO_FLOOR, eyes.view.position)).toBe(true);
        expect(eyes.view.height).toBe(1.6);
    });

    it.each(["walk", "fly"] as const)("see the table they are sent to (%s)", (mode) => {
        const eyes = eyesIn(mode);
        eyes.lookAt(TABLE.centre, 3, TABLE.approach);
        const { position, heading } = eyes.view;
        const ahead = headingVector(heading);
        const away = { x: TABLE.centre.x - position.x, z: TABLE.centre.z - position.z };
        expect(away.x * ahead.x + away.z * ahead.z).toBeCloseTo(distanceBetween(position, TABLE.centre), 5);
        const seen = seenThrough(CASINO_FLOOR, { ...eyes.view, fieldOfView: 1, aspect: 1 }, 0, 0);
        expect(seen?.station?.id).toBe(TABLE.id);
    });

    it("go as near as they can to something that cannot be stood in front of", () => {
        const eyes = eyesIn("walk");
        eyes.lookAt(TABLE.centre, 3);
        expect(canStandAt(CASINO_FLOOR, eyes.view.position)).toBe(true);
        expect(distanceBetween(eyes.view.position, TABLE.centre)).toBeLessThan(3);
    });

    it("stay where they are when the casino changes round them, unless something now stands there", () => {
        const eyes = eyesIn("walk");
        eyes.goTo({ x: -7, z: 8 });
        eyes.look(0.4, 0.2);
        const { view } = eyes;
        eyes.enter({ ...CASINO_FLOOR });
        expect(eyes.view).toEqual(view);

        const { approach } = TABLE;
        eyes.goTo(approach);
        const inTheWay: FloorLayout = {
            ...CASINO_FLOOR,
            obstacles: [...CASINO_FLOOR.obstacles, { kind: "capsule", from: approach, to: approach, radius: 0.5 }],
        };
        eyes.enter(inTheWay);
        expect(canStandAt(inTheWay, eyes.view.position)).toBe(true);
        expect(distanceBetween(eyes.view.position, approach)).toBeGreaterThan(0.1);
    });
});
