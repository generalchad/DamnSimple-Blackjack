import type { BallPlaces, CueStroke } from "../PoolShot";
import { MOST_RAISE, playShot, raiseOf } from "../PoolShot";
import { AMERICAN_TABLE, BRITISH_TABLE } from "../PoolTable";

/** The cue ball, a ball in its way, and one behind that. */
const LINE: BallPlaces = [
    { x: -0.6, z: 0 },
    { x: -0.25, z: 0 },
    { x: 0.4, z: 0 },
];
const stroke = (changes: Partial<CueStroke> = {}): CueStroke => ({
    aim: { x: 1, z: 0 },
    power: 70,
    follow: 0,
    side: 0,
    raise: 0,
    ...changes,
});

describe.each([
    ["the American table", AMERICAN_TABLE],
    ["the British table", BRITISH_TABLE],
])("a raised cue on %s", (_, table) => {
    it("jumps over a ball when the shot is hard enough", () => {
        const shot = playShot(table, LINE, stroke({ raise: MOST_RAISE }));
        expect(shot).toMatchObject({ firstHit: 2, hasJumped: true, offTable: [] });
    });

    it("does not clear the ball with a soft shot, or with a level cue", () => {
        const soft = playShot(table, LINE, stroke({ raise: MOST_RAISE, power: 35 }));
        expect(soft).toMatchObject({ firstHit: 1, hasJumped: false });
        expect(playShot(table, LINE, stroke({ power: 100 }))).toMatchObject({ firstHit: 1, hasJumped: false });
    });

    it("sends the cue ball off the table when the shot is far too hard", () => {
        const shot = playShot(table, LINE, stroke({ raise: MOST_RAISE, power: 100 }));
        expect(shot).toMatchObject({ offTable: [0], firstHit: null, hasJumped: true });
        expect(shot.places[0]).toBeNull();
    });

    it("knocks a ball off the table when it hits it from above", () => {
        const [x, near] = [table.length / 2 - 0.27, 0.24];
        const places = [
            { x: x - near, z: 0 },
            { x, z: 0 },
        ];
        const shot = playShot(table, places, stroke({ raise: 2, power: 100 }));
        expect(shot.offTable).toContain(1);
    });

    it.each([
        ["right", 3, -1],
        ["left", -3, 1],
    ])("curves to the %s of the player with spin on that side", (__, side, sign) => {
        const [end] = playShot(table, [{ x: -0.8, z: 0 }], stroke({ raise: 4, power: 25, side })).places;
        expect(Math.sign(end!.z)).toBe(sign);
        expect(Math.abs(end!.z)).toBeGreaterThan(0.05);
    });
});

it("does not call a hop a jump when it goes over nothing", () => {
    const shot = playShot(AMERICAN_TABLE, [{ x: -0.6, z: 0 }, null, { x: 0.4, z: 0 }], stroke({ raise: 4 }));
    expect(shot.hasJumped).toBe(false);
});

it("points the cue as steeply as each step says", () => {
    for (let step = 0; step <= MOST_RAISE; step++) {
        const { degrees, slope } = raiseOf(step);
        expect(slope).toBeCloseTo(Math.tan((degrees * Math.PI) / 180), 3);
    }
});
