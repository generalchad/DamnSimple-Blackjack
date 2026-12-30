import type { Steps } from "../../figures/KeyWalk";
import { keepBehindLine, LINE_REACH, LINE_Z, THROWING_Z, watchingPlace } from "../DartPlan";
import { DartPlayer } from "../DartPlayer";

const STILL: Steps = { forward: 0, sideways: 0, turn: 0, isRunning: false };

function run(player: DartPlayer, seconds: number, steps: Partial<Steps> = {}, mayThrow = true): void {
    for (let time = 0; time < seconds; time += 1 / 60) {
        player.step(1 / 60, { ...STILL, ...steps }, mayThrow);
    }
}

describe("the floor in front of a dartboard", () => {
    it("has a place to watch from for every seat, apart from each other and from the thrower", () => {
        const places = [0, 1, 2, 3].map(watchingPlace);
        for (const [index, place] of places.entries()) {
            expect(keepBehindLine(place)).toEqual(place);
            expect(Math.hypot(place.x, place.z - THROWING_Z)).toBeGreaterThan(1);
            for (const other of places.slice(0, index)) {
                expect(Math.hypot(place.x - other.x, place.z - other.z)).toBeGreaterThan(0.6);
            }
        }
    });
});

describe("DartPlayer", () => {
    it("watches from the side, looking at the board and the thrower", () => {
        const player = new DartPlayer(0);
        expect(player.place).toEqual(watchingPlace(0));
        const toThrower = Math.atan2(-player.place.x, THROWING_Z - player.place.z);
        const toBoard = Math.atan2(-player.place.x, -player.place.z);
        const [low, high] = [toThrower, toBoard].map((angle) => (angle + 2 * Math.PI) % (2 * Math.PI)).sort();
        const heading = (player.heading + 2 * Math.PI) % (2 * Math.PI);
        expect(heading).toBeGreaterThan(low);
        expect(heading).toBeLessThan(high);
    });

    it("walks to the line, takes a stand there, and steps aside again", () => {
        const player = new DartPlayer(1);
        player.walkToLine();
        run(player, 0.4);
        expect(player.isAtLine).toBe(false);
        run(player, 2);
        expect(player.isAtLine).toBe(true);
        expect(player.place.z).toBe(THROWING_Z);
        expect(Math.abs(player.place.x)).toBeLessThan(LINE_REACH);
        player.stepAside();
        run(player, 3);
        expect(player.isAtLine).toBe(false);
        expect(player.place).toEqual(watchingPlace(1));
    });

    it("takes a stand by walking up to the line with the keys, but only on their turn", () => {
        for (const mayThrow of [true, false]) {
            const player = new DartPlayer(0);
            player.standAt({ x: 0.1, z: LINE_Z + 1.2 }, Math.PI);
            run(player, 1.5, { forward: 1 }, mayThrow);
            expect(player.isAtLine).toBe(mayThrow);
            expect(player.place.z).toBeCloseTo(THROWING_Z, 9);
        }
    });

    it("steps to either side at the line, and walks away from it backwards", () => {
        const player = new DartPlayer(0, () => true);
        player.walkToLine();
        expect(player.isAtLine).toBe(true);
        const { x } = player.place;
        run(player, 0.3, { sideways: 1 });
        // Their right is toward -X.
        expect(player.place.x).toBeLessThan(x);
        run(player, 3, { sideways: 1 });
        expect(player.place.x).toBe(-LINE_REACH);
        run(player, 0.5, { forward: -1 });
        expect(player.isAtLine).toBe(false);
        expect(player.place.z).toBeGreaterThan(THROWING_Z + 0.3);
        // Standing still there, nobody drags them back.
        run(player, 1);
        expect(player.isAtLine).toBe(false);
    });

    it("never steps over the line or out of the space of the board", () => {
        const player = new DartPlayer(0);
        for (const heading of [0, 1, 2, 3, 4, 5]) {
            player.standAt({ x: 0, z: LINE_Z + 1 }, heading);
            run(player, 3, { forward: 1 }, false);
            expect(keepBehindLine(player.place)).toEqual(player.place);
        }
    });
});
