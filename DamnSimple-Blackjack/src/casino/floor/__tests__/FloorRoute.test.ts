import { distanceBetween, FloorPoint } from "../FloorGeometry";
import { CASINO_FLOOR, FloorLayout } from "../FloorLayout";
import { findRoute, canWalkStraight } from "../FloorRoute";
import { canStandAt, clampToFloor, walkToward } from "../FloorMovement";

const { rooms, stations, spawn } = CASINO_FLOOR;
const FRAME_STEP = 0.08;

/** Follows a route in short frames. Returns where the player ends, how far they walked, and any illegal place. */
function follow(from: FloorPoint, route: readonly FloorPoint[]) {
    let position = from;
    let walked = 0;
    let trespassed: FloorPoint | null = null;
    for (const waypoint of route) {
        let status = "walking";
        while (status === "walking") {
            const result = walkToward(CASINO_FLOOR, position, waypoint, FRAME_STEP);
            walked += distanceBetween(position, result.position);
            position = result.position;
            status = result.status;
            if (!canStandAt(CASINO_FLOOR, position)) trespassed ??= position;
        }
        if (status === "blocked") break;
    }
    return { position, walked, trespassed };
}

/** Places to stand all over the floor, the same ones on every run. */
function scatteredPlaces(count: number): FloorPoint[] {
    const places: FloorPoint[] = [];
    for (let i = 1; places.length < count; i++) {
        // Multiples of these two fractions spread evenly over a square without lining up.
        const point = { x: -20 + 40 * ((i * 0.7548776662) % 1), z: -10 + 26 * ((i * 0.5698402909) % 1) };
        if (canStandAt(CASINO_FLOOR, point)) places.push(point);
    }
    return places;
}

const describePoint = ({ x, z }: FloorPoint): string => `${x.toFixed(2)},${z.toFixed(2)}`;

describe("finding a route", () => {
    it.each(stations.map((station) => [station.id, station] as const))(
        "walks from the entrance to %s and back",
        (_id, { approach }) => {
            for (const [from, to] of [
                [spawn.position, approach],
                [approach, spawn.position],
            ]) {
                const { position, trespassed } = follow(from, findRoute(CASINO_FLOOR, from, to));
                expect(distanceBetween(position, to)).toBeLessThan(1e-4);
                expect(trespassed).toBeNull();
            }
        },
    );

    it("arrives between any two places without entering a wall or a table", () => {
        const places = scatteredPlaces(120);
        const failures: string[] = [];
        places.forEach((from, i) => {
            const to = places[(i * 7 + 3) % places.length];
            const { position, trespassed } = follow(from, findRoute(CASINO_FLOOR, from, to));
            if (distanceBetween(position, to) > 1e-4 || trespassed !== null) {
                failures.push(`${describePoint(from)} to ${describePoint(to)} ended at ${describePoint(position)}`);
            }
        });
        expect(failures).toEqual([]);
    });

    it("starts and ends anywhere a walk can leave a player, such as pressed into a corner", () => {
        const failures: string[] = [];
        for (const { minX, maxX, minZ, maxZ } of rooms) {
            for (const corner of [
                { x: minX, z: minZ },
                { x: minX, z: maxZ },
                { x: maxX, z: minZ },
                { x: maxX, z: maxZ },
            ]) {
                const cornered = clampToFloor(CASINO_FLOOR, corner);
                for (const [from, to] of [
                    [spawn.position, cornered],
                    [cornered, spawn.position],
                ]) {
                    const { position } = follow(from, findRoute(CASINO_FLOOR, from, to));
                    if (distanceBetween(position, to) > 1e-4) failures.push(describePoint(corner));
                }
            }
        }
        expect(failures).toEqual([]);
    });

    it("goes straight when nothing is in the way", () => {
        const target = { x: 0.5, z: -5 };
        expect(findRoute(CASINO_FLOOR, spawn.position, target)).toEqual([target]);
    });

    it("walks round the table that stops a straight walk, by the shorter side", () => {
        const table = stations.find(({ id }) => id === "blackjack-1")!;
        const from = { x: table.centre.x + 0.5, z: table.approach.z };
        const target = { x: table.centre.x + 0.5, z: table.centre.z + 2 };
        expect(canWalkStraight(CASINO_FLOOR, from, target)).toBe(false);

        const route = findRoute(CASINO_FLOOR, from, target);
        expect(route.length).toBeGreaterThan(1);
        expect(route.every(({ x }) => x > table.centre.x)).toBe(true);
        expect(follow(from, route).walked).toBeLessThan(5);
    });

    it("takes a click on a table to the nearest place to stand", () => {
        const { centre } = stations.find(({ id }) => id === "holdem-1")!;
        const route = findRoute(CASINO_FLOOR, spawn.position, centre);
        expect(route[route.length - 1]).toEqual(clampToFloor(CASINO_FLOOR, centre));
    });

    it("says so when there is no way", () => {
        const sealed: FloorLayout = {
            ...CASINO_FLOOR,
            obstacles: [
                ...CASINO_FLOOR.obstacles,
                { kind: "capsule", from: { x: -2, z: -6 }, to: { x: 2, z: -6 }, radius: 0.15 },
            ],
        };
        expect(findRoute(sealed, spawn.position, { x: 0, z: -4 })).toEqual([]);
    });
});
