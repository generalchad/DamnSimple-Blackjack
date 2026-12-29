import { FlatMotion } from "../FlatMotion";
import { BallSpin, FlatPiece, FlatSurface, LEVEL } from "../FlatSurface";

const RADIUS = 0.028;
const CLOTH: FlatSurface = {
    friction: 0.15,
    grip: 2,
    pull: LEVEL,
    pieceBounce: 0.95,
    walls: [{ from: { x: 1, z: -5 }, to: { x: 1, z: 5 }, bounce: 0.75 }],
    pegs: [],
    pockets: [],
};

function ball(x: number, speed: number, spin?: BallSpin): FlatPiece {
    const piece = { position: { x, z: 0 }, velocity: { x: speed, z: 0 }, radius: RADIUS, mass: 1 };
    return spin === undefined ? piece : { ...piece, spin };
}

const roll = (x: number, side = 0): BallSpin => ({ roll: { x, z: 0 }, side });

/** Where the cue ball ends after it hits another one head on, from where they met. */
function afterFullHit(rollSpeed: number): number {
    const motion = new FlatMotion({ ...CLOTH, walls: [] }, [ball(0, 1.5, roll(rollSpeed)), ball(0.1, 0)]);
    motion.run(60);
    return motion.pieces[0]!.position.x - (0.1 - 2 * RADIUS);
}

it("follows, stops or draws back after a full hit", () => {
    expect(afterFullHit(1.8)).toBeGreaterThan(0.2);
    expect(Math.abs(afterFullHit(0.06))).toBeLessThan(0.06);
    expect(afterFullHit(-1.8)).toBeLessThan(-0.2);
});

it("lets a ball that was struck in the middle slide first, and then roll", () => {
    const motion = new FlatMotion({ ...CLOTH, walls: [] }, [ball(0, 2, roll(0))]);
    motion.run(0.05);
    const sliding = motion.pieces[0]!;
    expect(sliding.spin!.roll.x).toBeLessThan(sliding.velocity.x);
    motion.run(0.5);
    const rolling = motion.pieces[0]!;
    expect(rolling.spin!.roll.x).toBeCloseTo(rolling.velocity.x, 9);
    // A sliding ball keeps five sevenths of its speed by the time it rolls.
    expect(rolling.velocity.x).toBeGreaterThan(1.33);
    expect(rolling.velocity.x).toBeLessThan((2 * 5) / 7 + 1e-9);
});

it.each([
    ["right", 1.5],
    ["left", -1.5],
])("throws a ball with %s side along the cushion", (_name, side) => {
    const motion = new FlatMotion(CLOTH, [ball(0.8, 1.5, roll(1.5, side))]);
    motion.run(60);
    const { x, z } = motion.pieces[0]!.position;
    expect(x).toBeLessThan(0.8);
    expect(Math.sign(z)).toBe(Math.sign(side));
    expect(Math.abs(z)).toBeGreaterThan(0.1);
});

it("comes to rest for good, and refuses spin that makes no sense", () => {
    const motion = new FlatMotion(CLOTH, [ball(0, 3, roll(-3, 2))]);
    motion.run(60);
    expect(motion.isAtRest).toBe(true);
    expect(motion.step()).toEqual([]);
    expect(() => new FlatMotion(CLOTH, [ball(0, 1, roll(NaN))])).toThrow("Piece 0");
    expect(() => new FlatMotion({ ...CLOTH, grip: -1 }, [])).toThrow("surface");
});
