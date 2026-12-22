import { clearanceFrom, distanceBetween, FloorPoint, headingVector } from "../FloorGeometry";
import { CASINO_FLOOR, PLAYER_RADIUS, WALL_RADIUS } from "../FloorLayout";
import { canStandAt, clampToFloor, moveOnFloor, walkToward } from "../FloorMovement";
import { outlineContains } from "../FloorOutline";
import { marksAlong, pointOn } from "../FloorPath";
import { findStationInReach } from "../StationTriggers";

const { rooms, doorways, stations, spawn } = CASINO_FLOOR;
const GRID = 0.2;
const HEADINGS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);

const BOUNDS = {
    minX: Math.min(...rooms.map(({ outline }) => outline.bounds.minX)),
    maxX: Math.max(...rooms.map(({ outline }) => outline.bounds.maxX)),
    minZ: Math.min(...rooms.map(({ outline }) => outline.bounds.minZ)),
    maxZ: Math.max(...rooms.map(({ outline }) => outline.bounds.maxZ)),
};

/** Grid points over the whole floor and `margin` past its edges. */
function gridPoints(margin: number, spacing = GRID): FloorPoint[] {
    const points: FloorPoint[] = [];
    for (let x = BOUNDS.minX - margin; x <= BOUNDS.maxX + margin; x += spacing) {
        for (let z = BOUNDS.minZ - margin; z <= BOUNDS.maxZ + margin; z += spacing) {
            points.push({ x, z });
        }
    }
    return points;
}

const STANDABLE = gridPoints(0).filter((point) => canStandAt(CASINO_FLOOR, point));

const stationNamed = (id: string) => {
    const station = stations.find((candidate) => candidate.id === id);
    if (station === undefined) throw new Error(`No station ${id}`);
    return station;
};

/** Walks to a target in short frames, and returns where the player stopped and why. */
function walkAllTheWay(from: FloorPoint, target: FloorPoint) {
    let result = walkToward(CASINO_FLOOR, from, target, 0.05);
    for (let frame = 0; frame < 2_000 && result.status === "walking"; frame++) {
        result = walkToward(CASINO_FLOOR, result.position, target, 0.05);
    }
    return result;
}

describe("casino floor layout", () => {
    it("has the Rotunda, the four wings and the entrance, each with somewhere to stand", () => {
        expect(rooms.map(({ id }) => id).sort()).toEqual(
            ["card-pit", "dice-lounge", "entrance", "poker-room", "rotunda", "slots-alley"].sort(),
        );
        expect(canStandAt(CASINO_FLOOR, spawn.position)).toBe(true);
    });

    it("gives every station its own id, inside its room and clear of everything else", () => {
        expect(new Set(stations.map(({ id }) => id)).size).toBe(stations.length);
        for (const station of stations) {
            const others = CASINO_FLOOR.obstacles.filter((obstacle) => obstacle !== station.footprint);
            for (const obstacle of others) {
                expect(clearanceFrom(station.centre, obstacle).distance).toBeGreaterThan(0.4);
            }
            expect(rooms.filter((room) => room.id === station.roomId)).toHaveLength(1);
        }
    });

    it("leaves no pocket cut off from the entrance", () => {
        const key = ({ x, z }: FloorPoint): string => `${Math.round(x / GRID)},${Math.round(z / GRID)}`;
        const unreached = new Map(STANDABLE.map((point) => [key(point), point]));
        const queue = [spawn.position];
        unreached.delete(key(spawn.position));
        for (let point = queue.pop(); point !== undefined; point = queue.pop()) {
            for (const [dx, dz] of [
                [GRID, 0],
                [-GRID, 0],
                [0, GRID],
                [0, -GRID],
            ]) {
                const neighbour = unreached.get(key({ x: point.x + dx, z: point.z + dz }));
                if (neighbour !== undefined) {
                    unreached.delete(key(neighbour));
                    queue.push(neighbour);
                }
            }
        }
        expect(STANDABLE.length).toBeGreaterThan(5_000);
        expect([...unreached.values()]).toEqual([]);
    });
});

it("gives the Rotunda a wall that is round all the way", () => {
    const { outline } = rooms.find(({ id }) => id === "rotunda")!;
    for (const side of outline.sides) {
        for (const { x, z } of marksAlong(side, 0.5).map((mark) => pointOn(side, mark))) {
            expect(Math.hypot(x, z)).toBeCloseTo(8, 3);
        }
    }
});

describe("walking", () => {
    it("never leaves the floor or enters an obstacle, from anywhere in any direction", () => {
        const escapes: string[] = [];
        for (const from of gridPoints(0, 1).filter((point) => canStandAt(CASINO_FLOOR, point))) {
            for (const heading of HEADINGS) {
                const { x, z } = headingVector(heading);
                const to = moveOnFloor(CASINO_FLOOR, from, { x, z });
                if (!canStandAt(CASINO_FLOOR, to)) escapes.push(`${from.x},${from.z} heading ${heading}`);
            }
        }
        expect(escapes).toEqual([]);
    });

    it("cannot be carried through a wall by one very long frame", () => {
        const { position } = spawn;
        const besideWall = 2 - WALL_RADIUS - PLAYER_RADIUS;
        expect(moveOnFloor(CASINO_FLOOR, position, { x: 100, z: 0 }).x).toBeCloseTo(besideWall, 4);
        expect(moveOnFloor(CASINO_FLOOR, position, { x: -100, z: 0 }).x).toBeCloseTo(-besideWall, 4);
        expect(moveOnFloor(CASINO_FLOOR, position, { x: 0, z: -100 }).z).toBeCloseTo(-10 - besideWall, 4);
    });

    it("can always walk away again from wherever it ends up", () => {
        const canWalkAway = (from: FloorPoint): boolean =>
            HEADINGS.some((heading) => {
                const { x, z } = headingVector(heading);
                const to = moveOnFloor(CASINO_FLOOR, from, { x: x * 0.5, z: z * 0.5 });
                return distanceBetween(from, to) > 0.49;
            });
        const stuck = STANDABLE.filter((from) => !canWalkAway(from));
        expect(stuck).toEqual([]);
    });

    it.each(stations.map(({ id }) => id))("slides round %s instead of catching on it", (id) => {
        const { approach, centre, footprint } = stationNamed(id);
        const inward = { x: centre.x - approach.x, z: centre.z - approach.z };
        const touching = moveOnFloor(CASINO_FLOOR, approach, { x: inward.x * 0.6, z: inward.z * 0.6 });
        expect(clearanceFrom(touching, footprint).distance).toBeCloseTo(PLAYER_RADIUS, 4);

        for (const side of [1, -1]) {
            let position = touching;
            for (let frame = 0; frame < 10; frame++) {
                const { outX, outZ } = clearanceFrom(position, footprint);
                // Pushing into the station as hard as along it must still carry the player along.
                const next = moveOnFloor(CASINO_FLOOR, position, {
                    x: (-outZ * side - outX) * 0.05,
                    z: (outX * side - outZ) * 0.05,
                });
                // The seam between two cabinets may slow a player a little, never stop them.
                expect(distanceBetween(position, next)).toBeGreaterThan(0.03);
                position = next;
            }
            expect(distanceBetween(touching, position)).toBeGreaterThan(0.3);
        }
    });

    it.each(doorways.map((doorway, index) => [index, doorway] as const))(
        "passes doorway %i both ways from every angle that lines up with it",
        (_index, { centre, facing, width }) => {
            const place = (across: number, offset: number): FloorPoint => ({
                x: centre.x - facing.z * across + facing.x * offset,
                z: centre.z + facing.x * across + facing.z * offset,
            });
            for (const side of [1, -1]) {
                for (let across = -width / 2; across <= width / 2; across += 0.1) {
                    const from = clampToFloor(CASINO_FLOOR, place(across, -1.2 * side));
                    const target = place(-across / 2, 1.2 * side);
                    expect(walkAllTheWay(from, target).status).toBe("arrived");
                }
            }
        },
    );

    it("slides along the wall beside a door and through it", () => {
        const from = clampToFloor(CASINO_FLOOR, { x: -7, z: 2.5 });
        const { position } = walkAllTheWay(from, { x: -10, z: 0 });
        expect(position.x).toBeCloseTo(-10, 4);
    });

    it("stops and says so when a table stands squarely in the way", () => {
        const { approach, centre } = stationNamed("blackjack-1");
        const result = walkAllTheWay(approach, { x: centre.x, z: centre.z + 2 });
        expect(result.status).toBe("blocked");
        expect(canStandAt(CASINO_FLOOR, result.position)).toBe(true);
    });

    it("stays put for a zero or broken offset", () => {
        expect(moveOnFloor(CASINO_FLOOR, spawn.position, { x: 0, z: 0 })).toEqual(spawn.position);
        expect(moveOnFloor(CASINO_FLOOR, spawn.position, { x: Number.NaN, z: 1 })).toEqual(spawn.position);
        expect(walkToward(CASINO_FLOOR, spawn.position, spawn.position, 1).status).toBe("arrived");
    });
});

describe("clicking to walk", () => {
    it("leaves a point a player can stand on alone", () => {
        expect(clampToFloor(CASINO_FLOOR, spawn.position)).toEqual(spawn.position);
    });

    it("turns any click, on or off the floor, into somewhere to stand", () => {
        const unusable = gridPoints(3, 0.7).filter(
            (point) => !canStandAt(CASINO_FLOOR, clampToFloor(CASINO_FLOOR, point)),
        );
        expect(unusable).toEqual([]);
    });

    it("sends a click on a cabinet, or on the wall behind it, to the front of that cabinet", () => {
        const { centre, approach } = stationNamed("slots-classic-2");
        for (const z of [centre.z, centre.z + 0.6]) {
            const chosen = clampToFloor(CASINO_FLOOR, { x: centre.x, z });
            expect(Math.abs(chosen.x - approach.x)).toBeLessThan(0.45);
            expect(findStationInReach(CASINO_FLOOR, chosen, 0)?.id).toBe("slots-classic-2");
        }
    });

    it("picks the nearest such place to a click on the floor, give or take a step of the search", () => {
        const tooFar = gridPoints(0, 0.9)
            .filter((point) => rooms.some(({ outline }) => outlineContains(outline, point)))
            .filter((target) => {
                const chosen = distanceBetween(target, clampToFloor(CASINO_FLOOR, target));
                return STANDABLE.some((point) => distanceBetween(target, point) < chosen - 0.15);
            });
        expect(tooFar).toEqual([]);
    });
});

describe("station triggers", () => {
    it.each(stations.map(({ id }) => id))("offers %s to a player standing at it and facing it", (id) => {
        const { approach, heading } = stationNamed(id);
        expect(canStandAt(CASINO_FLOOR, approach)).toBe(true);
        expect(findStationInReach(CASINO_FLOOR, approach, heading)?.id).toBe(id);
        expect(findStationInReach(CASINO_FLOOR, approach, heading + Math.PI)).toBeNull();
    });

    it("offers the Concierge from every side of the counter", () => {
        for (const heading of HEADINGS) {
            const { x, z } = headingVector(heading);
            expect(findStationInReach(CASINO_FLOOR, { x: -x * 2, z: -z * 2 }, heading)?.id).toBe("concierge");
        }
    });

    it("offers nothing on entering, or through a wall", () => {
        expect(findStationInReach(CASINO_FLOOR, spawn.position, spawn.heading)).toBeNull();
        const besideWall = {
            ...CASINO_FLOOR,
            stations: [{ ...stationNamed("concierge"), roomId: "card-pit" }],
        };
        expect(findStationInReach(besideWall, { x: 0, z: -2 }, 0)).toBeNull();
    });
});
