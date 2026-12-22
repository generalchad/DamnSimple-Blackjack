import { clearanceFrom, FloorPoint, rectContains } from "../FloorGeometry";
import { CASINO_FLOOR, PLAYER_RADIUS, WALL_RADIUS } from "../FloorLayout";
import { CEILING_HEIGHT, DOOR_HEIGHT, doorwaySides, stoolPlaces, wallPanels } from "../FloorSurfaces";

const { rooms, doorways, stations } = CASINO_FLOOR;
const midpoint = (from: FloorPoint, to: FloorPoint): FloorPoint => ({ x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 });

describe("doorway sides", () => {
    it("gives every doorway two sides, each leading to the other's room", () => {
        const sides = doorwaySides(CASINO_FLOOR);
        expect(sides).toHaveLength(doorways.length * 2);
        for (const { doorway, room, leadsTo } of sides) {
            expect(room).not.toBe(leadsTo);
            expect(sides.some((other) => other.doorway === doorway && other.room === leadsTo)).toBe(true);
        }
    });

    it("lets a player into every room from another", () => {
        const reached = new Set(doorwaySides(CASINO_FLOOR).map(({ room }) => room.id));
        expect(reached.size).toBe(rooms.length);
    });
});

describe.each(rooms.map((room) => [room.name, room] as const))("wall panels of the %s", (_name, room) => {
    const panels = wallPanels(CASINO_FLOOR, room);

    it("face into the room from the surface players bump against", () => {
        for (const { from, to, facing } of panels) {
            const middle = midpoint(from, to);
            const inFront = { x: middle.x + facing.x * 0.1, z: middle.z + facing.z * 0.1 };
            expect(rectContains(room, inFront)).toBe(true);
            expect(Math.hypot(facing.x, facing.z)).toBeCloseTo(1);
        }
        for (const { from, to, facing } of panels.filter(({ bottom }) => bottom === 0)) {
            const middle = midpoint(from, to);
            const nearest = Math.min(...CASINO_FLOOR.walls.map((wall) => clearanceFrom(middle, wall).distance));
            expect(nearest).toBeCloseTo(0);
            const insideTheWall = { x: middle.x - facing.x * WALL_RADIUS, z: middle.z - facing.z * WALL_RADIUS };
            const depth = Math.min(...CASINO_FLOOR.walls.map((wall) => clearanceFrom(insideTheWall, wall).distance));
            expect(depth).toBeCloseTo(-WALL_RADIUS);
        }
    });

    it("leave each doorway open below its lintel", () => {
        const own = doorwaySides(CASINO_FLOOR).filter((side) => side.room === room);
        const lintels = panels.filter(({ bottom }) => bottom > 0);
        expect(lintels).toHaveLength(own.length);
        for (const { bottom, top } of lintels) {
            expect(bottom).toBe(DOOR_HEIGHT);
            expect(top).toBe(CEILING_HEIGHT);
        }
        for (const { doorway } of own) {
            const blocked = panels
                .filter(({ bottom }) => bottom === 0)
                .some(({ from, to }) => {
                    const wall = { kind: "capsule", from, to, radius: 0 } as const;
                    return clearanceFrom(doorway.centre, wall).distance < doorway.width / 2 - 0.01;
                });
            expect(blocked).toBe(false);
        }
    });
});

describe("stools", () => {
    it.each(stations.map((station) => [station.id, station] as const))(
        "at %s leave room to walk up",
        (_id, station) => {
            for (const stool of stoolPlaces(station)) {
                const toTable = clearanceFrom(stool, station.footprint).distance;
                expect(toTable).toBeGreaterThan(0);
                expect(toTable).toBeLessThan(PLAYER_RADIUS);
                const { x, z } = station.approach;
                expect(Math.hypot(stool.x - x, stool.z - z)).toBeGreaterThan(PLAYER_RADIUS);
            }
        },
    );

    it("stand at every table and cabinet, but not at the round counter", () => {
        const without = stations.filter((station) => stoolPlaces(station).length === 0).map(({ id }) => id);
        expect(without).toEqual(["concierge"]);
    });
});
