import { groupRound, GroupMember, hitGroup } from "../GroupHit";

const ball = (x: number, z: number, speedX = 0): GroupMember => ({
    x,
    z,
    radius: 0.028,
    mass: 1,
    isInPlay: true,
    speedX,
    speedZ: 0,
});
const energyOf = (group: readonly GroupMember[]): number =>
    group.reduce((sum, { speedX, speedZ }) => sum + speedX * speedX + speedZ * speedZ, 0);

it("groups the pieces that touch, and those that touch them, but none further off", () => {
    const row = [0, 1, 2, 3].map((place) => ball(place * 0.056, 0));
    const alone = ball(4 * 0.056 + 0.01, 0);
    expect(groupRound(row[0], row[1], [...row, alone])).toEqual(row);
    expect(groupRound(row[0], row[1], [row[0], row[1], { ...row[2], isInPlay: false }, row[3]])).toHaveLength(2);
});

it("parts two pieces with the bounce asked for", () => {
    for (const speed of [0.5, 8]) {
        const pair = [ball(0, 0, speed), ball(0.056, 0)];
        hitGroup(pair, 0.9);
        expect((pair[1].speedX - pair[0].speedX) / speed).toBeCloseTo(0.9, 1);
        expect(pair[0].speedX + pair[1].speedX).toBeCloseTo(speed, 9);
    }
});

it("shares a hit between both balls that it lands on, and makes no energy", () => {
    const across = Math.sqrt(3) * 0.028;
    const [front, left, right] = [ball(0, 0, 5), ball(across, 0.028), ball(across, -0.028)];
    const group = [front, left, right];
    hitGroup(group, 0.95);
    expect(left.speedX).toBeCloseTo(right.speedX, 6);
    expect(left.speedZ).toBeCloseTo(-right.speedZ, 6);
    expect(left.speedX).toBeGreaterThan(2);
    expect(front.speedX + left.speedX + right.speedX).toBeCloseTo(5, 9);
    expect(energyOf(group)).toBeLessThan(25);
});
