import { BoardSpot, middleOf, THROW_DISTANCE } from "../../../games/darts/rules/DartBoard";
import { distance, moved } from "../../figures/Space";
import { Stride } from "../../figures/Walk";
import { DartActor } from "../DartActor";
import { AIMING, ArmState, DartArm, DRAWN } from "../DartArm";
import type { DartBody } from "../DartBody";
import { BOARD_Z, LINE_Z, pointOnBoard, THROWING_Z } from "../DartPlan";
import { DartFigureState, eyesAtLine, poseDartPlayer } from "../DartPose";

const FRAME = 1 / 60;
const HAND = { darts: 3, hasLetGo: false };

function stateAt(aim: BoardSpot, arm: ArmState = AIMING, stand = 1): DartFigureState {
    return {
        place: { x: 0, z: THROWING_Z },
        heading: Math.PI,
        stand,
        stride: new Stride().state,
        aim,
        arm,
        darts: 3,
        hasLetGo: false,
    };
}

describe("somebody who throws a dart", () => {
    it("stands behind the line, which is as far from the board as the rules say", () => {
        expect(LINE_Z - BOARD_Z).toBeCloseTo(THROW_DISTANCE, 9);
        const { parts } = poseDartPlayer(stateAt(middleOf(20, 3)));
        const low = parts.filter(({ from, to }) => Math.min(from.y, to.y) < 0.12);
        expect(low.length).toBeGreaterThan(1);
        for (const { from, to } of low) {
            expect(Math.min(from.z, to.z)).toBeGreaterThanOrEqual(LINE_Z);
        }
    });

    it.each([AIMING, DRAWN, { draw: 1, reach: 0 }, { draw: 0, reach: 1 }])(
        "holds the dart so that it points at the aim, with the hand within reach (%j)",
        (arm) => {
            for (const aim of [middleOf(20, 3), middleOf(3, 2), middleOf(11, 2), middleOf(6, 2)]) {
                const { ready, parts } = poseDartPlayer(stateAt(aim, arm));
                const target = pointOnBoard(aim);
                const there = moved(ready!.point, [ready!.way, distance(ready!.point, target)]);
                expect(distance(there, target)).toBeLessThan(0.01);
                // The thumb and two fingertips are on the barrel, wherever the arm is.
                const held = moved(ready!.point, [ready!.way, -0.056]);
                const touching = parts.filter(({ to }) => distance(to, held) < 0.02);
                expect(touching.length).toBeGreaterThanOrEqual(3);
                const lowerArm = parts.filter(({ width }) => width === 0.07).map(({ to }) => distance(to, held));
                expect(Math.min(...lowerArm)).toBeLessThan(0.17);
            }
        },
    );

    it("sees the board from their own eyes, which are where the head is drawn", () => {
        const eyes = eyesAtLine({ x: 0, z: THROWING_Z }, Math.PI);
        const { parts } = poseDartPlayer(stateAt(middleOf(20, 3)));
        const head = parts.find(({ shape }) => shape === "head")!;
        const middle = { ...head.from, y: (head.from.y + head.to.y) / 2 };
        expect(distance(eyes, middle)).toBeLessThan(0.15);
    });

    it("has one dart in the throwing hand and the rest in the other", () => {
        const spot = middleOf(20, 3);
        const count = (darts: number, stand: number) => {
            const { ready, spare } = poseDartPlayer({ ...stateAt(spot, AIMING, stand), darts });
            return [ready === null ? 0 : 1, spare.length];
        };
        expect(count(3, 1)).toEqual([1, 2]);
        expect(count(1, 1)).toEqual([1, 0]);
        expect(count(0, 1)).toEqual([0, 0]);
        expect(count(3, 0)).toEqual([0, 3]);
    });

    it("takes the next dart only once the arm is back", () => {
        const { ready, spare } = poseDartPlayer({ ...stateAt(middleOf(20, 3)), darts: 2, hasLetGo: true });
        expect(ready).toBeNull();
        expect(spare).toHaveLength(2);
    });
});

describe("DartArm", () => {
    function throwFrom(arm: DartArm, isReady = true) {
        const frames = [];
        for (let time = 0; !arm.isOver && time < 10; time += FRAME) {
            arm.step(FRAME, isReady);
            frames.push({ ...arm.state, time, hasLetGo: arm.hasLetGo });
        }
        return frames;
    }

    it("draws back, swings forward without a jump, lets go on the way, and comes down again", () => {
        for (const arm of [new DartArm(), new DartArm(DRAWN.draw)]) {
            const frames = throwFrom(arm);
            const release = frames.findIndex(({ hasLetGo }) => hasLetGo);
            expect(frames[release].reach).toBeGreaterThan(0.5);
            expect(frames[release].reach).toBeLessThan(1);
            expect(Math.max(...frames.slice(release).map(({ reach }) => reach))).toBeCloseTo(1, 5);
            expect(frames.at(-1)!.reach).toBeCloseTo(0, 5);
        }
    });

    it("throws at once from a hand that is drawn back already", () => {
        const release = (arm: DartArm): number => throwFrom(arm).find(({ hasLetGo }) => hasLetGo)!.time;
        expect(release(new DartArm(DRAWN.draw))).toBeLessThan(0.15);
        expect(release(new DartArm())).toBeGreaterThan(0.4);
    });

    it("keeps the dart for as long as it has to", () => {
        const arm = new DartArm(DRAWN.draw);
        arm.step(5, true, false);
        expect(arm.hasLetGo).toBe(false);
        arm.step(FRAME, true);
        expect(arm.hasLetGo).toBe(true);
    });

    it("waits for the thrower to get to the line, but not for ever", () => {
        const arm = new DartArm();
        arm.step(1, false);
        expect(arm.state).toEqual(AIMING);
        const frames = throwFrom(arm, false);
        expect(frames.at(-1)!.hasLetGo).toBe(true);
    });
});

describe("DartActor", () => {
    it("is ready once the figure stands at the line", () => {
        const actor = new DartActor();
        const body: DartBody = {
            isAtLine: false,
            place: { x: 1, z: THROWING_Z + 0.5 },
            heading: Math.PI,
            aim: middleOf(20, 3),
            draw: 0,
        };
        actor.step(FRAME, body, null, HAND);
        const atLine = { ...body, isAtLine: true, place: { x: 0, z: THROWING_Z } };
        actor.step(FRAME, atLine, null, HAND);
        expect(actor.isReady).toBe(false);
        for (let time = 0; time < 1; time += FRAME) {
            actor.step(FRAME, atLine, null, HAND);
        }
        expect(actor.isReady).toBe(true);
    });
});
