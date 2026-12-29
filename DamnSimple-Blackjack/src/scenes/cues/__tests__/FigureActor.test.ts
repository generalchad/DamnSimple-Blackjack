import { ComputerBody } from "../ComputerBody";
import type { CueBody } from "../CueBody";
import { downSight, standingSight } from "../CueEyes";
import { CuePlayer } from "../CuePlayer";
import { CueTable, stanceFor } from "../CueStance";
import { FigureActor, ShotReader } from "../FigureActor";
import { awayFrom } from "../TableWalk";

const TABLE: CueTable = {
    edge: { halfLength: 1.43, halfWidth: 0.795 },
    bed: { halfLength: 1.27, halfWidth: 0.635 },
    railHeight: 0.045,
};
const CLOTH = 0.885;
const FRAME = 1 / 60;
const BALL = { x: -0.8, z: 0.1 };

const readShot: ShotReader = (position, way, { pull }) => {
    const ball = { position, radius: 0.0286 };
    return { table: TABLE, ball, way, stance: stanceFor(TABLE, ball, way, []), pull, aside: { right: 0, up: 0 } };
};

function bodyAt(place: CueBody["place"], posture: CueBody["posture"] = "carry"): CueBody {
    const heading = Math.atan2(BALL.x - place.x, BALL.z - place.z);
    return { posture, place, heading, pull: 0, tip: { right: 0, up: 0, raise: 0 }, ball: null };
}

function run(actor: FigureActor, seconds: number, body: CueBody, ball: typeof BALL | null) {
    let state = actor.step(FRAME, body, ball, readShot);
    for (let time = FRAME; time < seconds; time += FRAME) {
        state = actor.step(FRAME, body, ball, readShot);
    }
    return state;
}

describe("FigureActor", () => {
    it("goes down over the cue within a second, and up again", () => {
        const actor = new FigureActor(CLOTH);
        const place = { x: -1.95, z: 0.1 };
        run(actor, 0.1, bodyAt(place), null);
        expect(run(actor, 1, bodyAt(place, "down"), BALL).shot).not.toBeNull();
        expect(actor.isDown).toBe(true);
        const up = run(actor, 1.5, bodyAt(place), null);
        expect(up).toMatchObject({ lean: 0, shot: null });
    });

    it("takes strides only while it moves", () => {
        const actor = new FigureActor(CLOTH);
        run(actor, 0.1, bodyAt({ x: 0, z: 1.2 }), null);
        let state = actor.step(FRAME, bodyAt({ x: 0, z: 1.2 }), null, readShot);
        for (let step = 0; step < 60; step++) {
            state = actor.step(FRAME, bodyAt({ x: step * 0.03, z: 1.2 }), null, readShot);
        }
        expect(state.stride.share).toBeGreaterThan(0.8);
        expect(run(actor, 1.5, bodyAt({ x: 1.77, z: 1.2 }), null).stride.share).toBeLessThan(0.05);
    });

    it("runs to a shot that is far away, and is ready only once it is there", () => {
        const actor = new FigureActor(CLOTH);
        run(actor, 0.1, bodyAt({ x: 1.95, z: 0.1 }), null);
        const early = run(actor, 0.5, bodyAt({ x: -1.95, z: 0.1 }, "down"), BALL);
        expect(early.place.x).toBeGreaterThan(-0.3);
        run(actor, 0.2, bodyAt({ x: -1.95, z: 0.1 }, "down"), BALL);
        expect(actor.isDown).toBe(false);
        run(actor, 1.5, bodyAt({ x: -1.95, z: 0.1 }, "down"), BALL);
        expect(actor.isDown).toBe(true);
    });

    it("stands up from one shot before it goes down for the next", () => {
        const actor = new FigureActor(CLOTH);
        const place = { x: -1.95, z: 0.1 };
        run(actor, 1, bodyAt(place, "down"), BALL);
        const next = run(actor, 0.2, bodyAt(place, "down"), { x: -0.5, z: 0.3 });
        expect(next.lean).toBeLessThan(1);
        run(actor, 2.5, bodyAt(place, "down"), { x: -0.5, z: 0.3 });
        expect(actor.isDown).toBe(true);
    });
});

describe("ComputerBody", () => {
    it("walks to its shot, leans in and moves the cue before the time for its move is up", () => {
        const computer = new ComputerBody(TABLE.edge, { x: 0.9, z: 1.3 }, () => false);
        const { place } = stanceFor(TABLE, { position: BALL, radius: 0.0286 }, { x: 1, z: 0 }, []);
        computer.goTo({ place, ball: BALL });
        const bodies = Array.from({ length: Math.round(3.4 / FRAME) }, () => computer.step(FRAME));
        expect(bodies[0].posture).not.toBe("down");
        expect(bodies.at(-1)).toMatchObject({ posture: "down", place });
        expect(Math.max(...bodies.map(({ pull }) => pull))).toBeGreaterThan(0.05);
    });

    it("steps back from the table when it is not its turn", () => {
        const computer = new ComputerBody(TABLE.edge, { x: 0.9, z: 1.3 }, () => false);
        computer.goTo({ place: { x: -1.7, z: 0.1 }, ball: BALL });
        Array.from({ length: 300 }, () => computer.step(FRAME));
        computer.rest();
        const bodies = Array.from({ length: 200 }, () => computer.step(FRAME));
        expect(bodies.at(-1)!.posture).toBe("carry");
        expect(awayFrom(TABLE.edge, bodies.at(-1)!.place).gap).toBeGreaterThan(0.9);
    });
});

describe("what a player sees", () => {
    const shot = readShot(BALL, { x: 1, z: 0 }, bodyAt({ x: -1.95, z: 0.1 }));

    it("looks along the cue from above it", () => {
        const { eye, heading } = downSight(shot, CLOTH, 0, false);
        expect(heading).toBeCloseTo(Math.PI / 2, 6);
        expect(eye.x).toBeLessThan(BALL.x);
        expect(eye.y).toBeGreaterThan(CLOTH + 0.1);
        expect(downSight(shot, CLOTH, 1, false).pitch).toBeGreaterThan(downSight(shot, CLOTH, 0, false).pitch);
    });

    it("keeps the camera behind the player near the table and under the lamp", () => {
        const player = new CuePlayer(TABLE.edge, { x: 0, z: 5 });
        for (const { eye } of [standingSight(player, TABLE.edge, true), downSight(shot, CLOTH, 1, true)]) {
            expect(awayFrom(TABLE.edge, eye).gap).toBeLessThanOrEqual(2.05 + 1e-9);
            expect(eye.y).toBeLessThan(2.05);
        }
    });
});
