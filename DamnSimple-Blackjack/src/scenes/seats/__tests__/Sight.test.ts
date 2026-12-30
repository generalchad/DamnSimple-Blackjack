import type { Point } from "../../figures/Space";
import { betweenSights, lookAtAll, lookFrom, Sight } from "../Sight";

const EYE: Point = { x: 0, y: 3.2, z: 3.9 };
const FELT: readonly Point[] = [
    { x: -2.3, y: 0, z: -2.9 },
    { x: 2.3, y: 0, z: -2.9 },
    { x: 4.4, y: 0, z: -2.6 },
    { x: -1.6, y: 0, z: 3 },
    { x: 1.6, y: 0, z: 3 },
];

/** Where a point is on the screen, from -1 to 1 each way. */
function onScreen({ eye, yaw, pitch, fieldOfView }: Sight, point: Point, aspect: number): { x: number; y: number } {
    const [x, y, z] = [point.x - eye.x, point.y - eye.y, point.z - eye.z];
    const along = x * Math.sin(yaw) + z * Math.cos(yaw);
    const depth = along * Math.cos(pitch) - y * Math.sin(pitch);
    const half = Math.tan(fieldOfView / 2);
    return {
        x: (x * Math.cos(yaw) - z * Math.sin(yaw)) / depth / half / aspect,
        y: (along * Math.sin(pitch) + y * Math.cos(pitch)) / depth / half,
    };
}

describe("the eyes of a seated player", () => {
    it.each([
        ["a desktop", 16 / 9],
        ["an old monitor", 4 / 3],
        ["a phone on its side", 844 / 390],
    ])("take in everything between the panels on %s", (_, aspect) => {
        const edges = { left: 0.03, right: 0.17, top: 0.1, bottom: 0.08 };
        const places = FELT.map((point) => onScreen(lookAtAll(EYE, FELT, aspect, edges), point, aspect));
        const [xs, ys] = [places.map(({ x }) => x), places.map(({ y }) => y)];
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(-1 + 2 * edges.left - 0.01);
        expect(Math.max(...xs)).toBeLessThanOrEqual(1 - 2 * edges.right + 0.01);
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1 + 2 * edges.bottom - 0.01);
        expect(Math.max(...ys)).toBeLessThanOrEqual(1 - 2 * edges.top + 0.01);
    });

    it("look toward the dealer, and to the side for what is there", () => {
        const none = { left: 0, right: 0, top: 0, bottom: 0 };
        const ahead = lookAtAll(EYE, [{ x: 0, y: 0, z: 0 }], 1.8, none);
        expect(Math.abs(ahead.yaw)).toBeCloseTo(Math.PI, 5);
        expect(ahead.pitch).toBeCloseTo(Math.atan2(3.2, 3.9), 5);
        // The player's left is toward +X.
        expect(Math.sin(lookAtAll(EYE, [{ x: 3, y: 0, z: 0 }], 1.8, none).yaw)).toBeGreaterThan(0.3);
    });
});

describe("changing from one view to another", () => {
    const [above, own] = [
        lookFrom({ x: 0, y: 15, z: 0 }, { x: 0, y: 0, z: -0.001 }, 0.46, { right: 0.2, up: 0 }),
        lookFrom(EYE, { x: 0, y: 0, z: 0 }, 1),
    ];

    it("starts at one and ends at the other", () => {
        expect(betweenSights(above, own, 0)).toEqual(above);
        const end = betweenSights(above, own, 1);
        expect(end.eye).toEqual(own.eye);
        expect(end.fieldOfView).toBeCloseTo(own.fieldOfView);
        expect(end.shift).toEqual({ right: 0, up: 0 });
    });

    it("turns the short way round", () => {
        const [left, right] = [
            { ...own, yaw: 3 },
            { ...own, yaw: -3 },
        ];
        expect(Math.abs(betweenSights(left, right, 0.5).yaw)).toBeCloseTo(Math.PI, 5);
    });
});
