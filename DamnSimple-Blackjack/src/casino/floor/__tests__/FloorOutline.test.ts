import { ArcObstacle, clearanceFrom, distanceBetween, FloorPoint } from "../FloorGeometry";
import {
    insetPoints,
    nearestInside,
    outlineArea,
    outlineContains,
    OutlineCorner,
    outlinePoints,
    outlineThrough,
    triangulate,
} from "../FloorOutline";
import {
    FloorPath,
    leftOf,
    lengthOf,
    marksAlong,
    nearestOn,
    pieceOf,
    pointOn,
    reversed,
    sideBetween,
} from "../FloorPath";

const CIRCLE: OutlineCorner[] = [
    { x: 0, z: -5, bend: 5 },
    { x: 0, z: 5, bend: 5 },
];
const SHAPES: [string, OutlineCorner[]][] = [
    ["a circle", CIRCLE],
    [
        "a square with one side bent out and one bent in",
        [
            { x: -3, z: -3, bend: 1 },
            { x: 3, z: -3 },
            { x: 3, z: 3, bend: -2 },
            { x: -3, z: 3 },
        ],
    ],
    [
        "an L, clockwise",
        [
            { x: 0, z: 0 },
            { x: 0, z: 6 },
            { x: 2, z: 6 },
            { x: 2, z: 2 },
            { x: 6, z: 2 },
            { x: 6, z: 0 },
        ],
    ],
    [
        "a slanted star",
        [
            { x: 0, z: -5 },
            { x: 1.3, z: -1.1 },
            { x: 5, z: 0.4 },
            { x: 1.2, z: 1.4, bend: 0.4 },
            { x: 0.2, z: 5 },
            { x: -1.4, z: 1 },
            { x: -5, z: 0 },
            { x: -1, z: -1.2 },
        ],
    ],
];

function gridOver(reach: number, spacing: number): FloorPoint[] {
    const count = Math.round((2 * reach) / spacing) + 1;
    return Array.from({ length: count * count }, (_, index) => ({
        x: -reach + (index % count) * spacing,
        z: -reach + Math.floor(index / count) * spacing,
    }));
}

/** Whether a point is inside a line of points, by adding up how far they turn round it. */
function isRoundedBy(points: readonly FloorPoint[], { x, z }: FloorPoint): boolean {
    const turn = points.reduce((sum, a, index) => {
        const b = points[(index + 1) % points.length];
        const [ax, az, bx, bz] = [a.x - x, a.z - z, b.x - x, b.z - z];
        return sum + Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    }, 0);
    return Math.abs(turn) > Math.PI;
}

describe.each(SHAPES)("the outline of %s", (_name, corners) => {
    const outline = outlineThrough(corners);
    const points = outlinePoints(outline);

    it("knows what is inside", () => {
        // Close to a curve the straight lines between the points cut it a little short.
        const clear = gridOver(7, 0.25).filter((point) =>
            outline.sides.every((side) => nearestOn(side, point).distance > 0.01),
        );
        expect(clear.filter((point) => outlineContains(outline, point) !== isRoundedBy(points, point))).toEqual([]);
        expect(clear.some((point) => outlineContains(outline, point))).toBe(true);
    });

    it("has the inside on the left of every side", () => {
        for (const side of outline.sides) {
            for (const mark of marksAlong(side, 0.5).slice(1, -1)) {
                const [point, left] = [pointOn(side, mark), leftOf(side, mark)];
                expect(outlineContains(outline, { x: point.x + left.x * 0.01, z: point.z + left.z * 0.01 })).toBe(true);
                expect(outlineContains(outline, { x: point.x - left.x * 0.01, z: point.z - left.z * 0.01 })).toBe(
                    false,
                );
            }
        }
    });

    it("is cut into triangles that cover the inside once", () => {
        const triangles = triangulate(points).map((triangle) => triangle.map((index) => points[index]));
        const areaOf = ([a, b, c]: FloorPoint[]): number =>
            Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
        expect(triangles.reduce((sum, triangle) => sum + areaOf(triangle), 0)).toBeCloseTo(outlineArea(outline), 6);
    });

    it("has a smaller line inside it, as far from every side as asked", () => {
        const inset = insetPoints(points, 0.1);
        inset.forEach((from, index) => {
            const to = inset[(index + 1) % inset.length];
            const [start, end] = [points[index], points[(index + 1) % points.length]];
            const length = distanceBetween(start, end);
            const awayFromSide = ({ x, z }: FloorPoint): number =>
                ((end.x - start.x) * (z - start.z) - (end.z - start.z) * (x - start.x)) / length;
            expect(awayFromSide(from)).toBeCloseTo(0.1);
            expect(awayFromSide(to)).toBeCloseTo(0.1);
        });
    });

    it("moves a point outside to the nearest one on the edge", () => {
        const edge = outline.sides.flatMap((side) => marksAlong(side, 0.02).map((mark) => pointOn(side, mark)));
        for (const point of gridOver(7, 1.4)) {
            const nearest = nearestInside(outline, point);
            if (outlineContains(outline, point)) {
                expect(nearest).toEqual(point);
            } else {
                const best = Math.min(...edge.map((candidate) => distanceBetween(candidate, point)));
                expect(distanceBetween(nearest, point)).toBeCloseTo(best, 2);
            }
        }
    });
});

it("makes a round room from two corners", () => {
    const circle = outlineThrough(CIRCLE);
    expect(circle.bounds.minX).toBeCloseTo(-5);
    expect(circle.bounds.maxX).toBeCloseTo(5);
    expect(outlineArea(circle)).toBeCloseTo(Math.PI * 25, 0);
    // These lie on the line between the corners, and level with the corners and the farthest points.
    for (const [x, z] of [
        [0, 0],
        [0, 4.9],
        [4.9, 0],
        [-4.9, 0],
    ]) {
        expect(outlineContains(circle, { x, z })).toBe(true);
    }
    for (const [x, z] of [
        [-6, 5],
        [-6, -5],
        [-6, 0],
        [6, 0],
    ]) {
        expect(outlineContains(circle, { x, z })).toBe(false);
    }
});

describe.each<[string, FloorPath]>([
    ["straight", sideBetween({ x: 1, z: 2 }, { x: 5, z: -1 }, 0)],
    ["bent out", sideBetween({ x: 1, z: 2 }, { x: 5, z: -1 }, 1.2)],
    ["bent in", sideBetween({ x: 1, z: 2 }, { x: 5, z: -1 }, -0.7)],
    ["half a circle", sideBetween({ x: 1, z: 2 }, { x: 5, z: -1 }, 2.5)],
])("a %s side", (_name, side) => {
    const length = lengthOf(side);

    it("runs from one corner to the other at an even pace", () => {
        expect(distanceBetween(pointOn(side, 0), side.from)).toBeCloseTo(0, 9);
        expect(distanceBetween(pointOn(side, length), side.to)).toBeCloseTo(0, 9);
        const step = distanceBetween(pointOn(side, 1), pointOn(side, 1.001));
        expect(step).toBeCloseTo(0.001, 6);
    });

    it("finds a place on it again from beside it", () => {
        for (const mark of marksAlong(side, 0.4)) {
            const [point, left] = [pointOn(side, mark), leftOf(side, mark)];
            const nearest = nearestOn(side, { x: point.x + left.x * 0.3, z: point.z + left.z * 0.3 });
            expect(nearest.along).toBeCloseTo(mark, 6);
            expect(nearest.distance).toBeCloseTo(0.3, 6);
        }
    });

    it("keeps its line when cut or walked backwards", () => {
        const piece = pieceOf(side, 1, 3);
        expect(lengthOf(piece)).toBeCloseTo(2, 9);
        expect(distanceBetween(pointOn(piece, 0.5), pointOn(side, 1.5))).toBeCloseTo(0, 9);
        const back = reversed(side);
        expect(distanceBetween(pointOn(back, 0.5), pointOn(side, length - 0.5))).toBeCloseTo(0, 9);
        expect(leftOf(back, 0.5).x).toBeCloseTo(-leftOf(side, length - 0.5).x, 9);
    });
});

it("measures how far a player is from a curved wall, and which way is out", () => {
    const path = sideBetween({ x: -2, z: 0 }, { x: 2, z: 0 }, 1);
    if (path.kind !== "arc") throw new Error("A bent side is an arc");
    const wall: ArcObstacle = { kind: "arc", path, radius: 0.15 };
    const middles = marksAlong(path, 0.001).map((mark) => pointOn(path, mark));
    for (const point of [...gridOver(4, 0.61), path.centre]) {
        const { distance, outX, outZ } = clearanceFrom(point, wall);
        expect(distance).toBeCloseTo(Math.min(...middles.map((middle) => distanceBetween(middle, point))) - 0.15, 3);
        expect(Math.hypot(outX, outZ)).toBeCloseTo(1, 9);
        if (distanceBetween(point, path.centre) < 0.02) {
            continue; // Every way out of here comes nearer to some other part of the wall.
        }
        const further = clearanceFrom({ x: point.x + outX * 0.01, z: point.z + outZ * 0.01 }, wall);
        expect(further.distance).toBeCloseTo(distance + 0.01, 3);
    }
});
