import { distanceToEdge, findFirstHit } from "../FirstHit";

const ball = (x: number, z: number) => ({ position: { x, z }, radius: 0.03 });
const RIGHT = { x: 1, z: 0 };

it("finds the nearest thing in the way, and the way it is pushed", () => {
    const hit = findFirstHit(ball(0, 0), RIGHT, [ball(0.8, 0), null, ball(0.5, 0), ball(-0.2, 0)], 2);
    expect(hit.index).toBe(2);
    expect(hit.distance).toBeCloseTo(0.44);
    expect(hit.push).toEqual({ x: expect.closeTo(1), z: expect.closeTo(0) });
});

it("pushes a thing that it clips to the side", () => {
    const { push } = findFirstHit(ball(0, 0), RIGHT, [ball(0.5, 0.03)], 2);
    expect(push!.z).toBeCloseTo(0.5);
    expect(push!.x).toBeCloseTo(Math.sqrt(3) / 2);
});

it("looks no farther than it is told, and passes what it just misses", () => {
    expect(findFirstHit(ball(0, 0), RIGHT, [ball(0.5, 0.061), ball(1.5, 0)], 1)).toEqual({
        distance: 1,
        index: null,
        push: null,
    });
});

it("measures the way to the edge of a table", () => {
    expect(distanceToEdge({ x: 0.2, z: 0 }, RIGHT, 1, 0.5)).toBeCloseTo(0.8);
    expect(distanceToEdge({ x: 0, z: 0 }, { x: Math.SQRT1_2, z: -Math.SQRT1_2 }, 1, 0.5)).toBeCloseTo(Math.SQRT1_2);
});
