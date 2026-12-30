import { turnTo } from "../CueBody";
import { CuePlayer, headingOf, WIDEST_AIM } from "../CuePlayer";
import { awayFrom } from "../TableWalk";

const EDGE = { halfLength: 1.43, halfWidth: 0.795 };
const STILL = { forward: 0, sideways: 0, turn: 0, isRunning: false };
const BALL = { x: 0.2, z: 0.1 };

function run(player: CuePlayer, seconds: number, steps = STILL, ball: typeof BALL | null = BALL): void {
    for (let time = 0; time < seconds; time += 1 / 60) {
        player.step(1 / 60, steps, ball);
    }
}

describe("CuePlayer", () => {
    it("starts beside the table and looks at it", () => {
        const player = new CuePlayer(EDGE, { x: 0, z: 1.5 });
        expect(player.way.z).toBeCloseTo(-1, 9);
        expect(player.posture).toBe("carry");
    });

    it("lays the cue on the table only near it, looking at the ball, and on their own shot", () => {
        const player = new CuePlayer(EDGE, { x: 0.2, z: 1.2 });
        run(player, 0.1, STILL, null);
        expect(player.posture).toBe("carry");
        run(player, 0.1);
        expect(player.posture).toBe("ready");
        player.look(1.5, 0);
        run(player, 0.1);
        expect(player.posture).toBe("carry");
        player.look(-1.5, 0);
        run(player, 1.5, { ...STILL, forward: -1 });
        expect(player.posture).toBe("carry");
    });

    it("walks round to a place and ends up looking at the ball", () => {
        const player = new CuePlayer(EDGE, { x: 0, z: 1.2 });
        player.walkTo({ x: 0.3, z: -1.3 }, true);
        run(player, 5);
        expect(player.isWalking).toBe(false);
        expect(player.place).toEqual({ x: 0.3, z: -1.3 });
        const wanted = headingOf({ x: BALL.x - 0.3, z: BALL.z + 1.3 });
        expect(Math.abs(turnTo(player.heading, wanted))).toBeLessThan(0.01);
        expect(player.posture).toBe("ready");
    });

    it("is there at once for somebody who asked for less motion", () => {
        const player = new CuePlayer(EDGE, { x: 0, z: 1.2 }, () => true);
        player.walkTo({ x: 0.3, z: -1.3 }, true);
        player.step(1 / 60, STILL, BALL);
        expect(player.place).toEqual({ x: 0.3, z: -1.3 });
        expect(player.posture).toBe("ready");
    });

    it("circles the table with the eyes on the ball", () => {
        const player = new CuePlayer(EDGE, { x: 0, z: 1.2 });
        player.circle(1);
        run(player, 2);
        player.circle(0);
        expect(player.place.x).toBeLessThan(-1);
        const wanted = headingOf({ x: BALL.x - player.place.x, z: BALL.z - player.place.z });
        expect(Math.abs(turnTo(player.heading, wanted))).toBeLessThan(0.15);
    });

    it("aims from where they stand and turns the cue only a little", () => {
        const player = new CuePlayer(EDGE, { x: 0.2, z: 1.4 });
        player.leanIn(BALL);
        const straight = player.heading;
        expect(player.way.z).toBeCloseTo(-1, 9);
        player.turnAim(0.1);
        expect(turnTo(straight, player.heading)).toBeCloseTo(0.1, 9);
        player.turnAim(5);
        expect(turnTo(straight, player.heading)).toBeCloseTo(WIDEST_AIM, 9);
        player.turnAim(-9);
        expect(turnTo(straight, player.heading)).toBeCloseTo(-WIDEST_AIM, 9);
    });

    it("stands up as soon as they walk", () => {
        const player = new CuePlayer(EDGE, { x: 0.2, z: 1.4 });
        player.leanIn(BALL);
        run(player, 0.5);
        expect(player.posture).toBe("down");
        run(player, 0.2, { ...STILL, sideways: 1 });
        expect(player.posture).not.toBe("down");
    });

    it("never walks onto the table", () => {
        const player = new CuePlayer(EDGE, { x: 0.2, z: 1.4 });
        run(player, 3, { ...STILL, forward: 1 });
        expect(awayFrom(EDGE, player.place).gap).toBeGreaterThan(0.2);
    });
});
