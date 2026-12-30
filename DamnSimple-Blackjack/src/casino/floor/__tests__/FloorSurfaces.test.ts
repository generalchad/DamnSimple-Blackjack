import { DOOR_HEIGHT } from "../CasinoMap";
import { clearanceFrom, FloorPoint } from "../FloorGeometry";
import { CASINO_FLOOR } from "../CasinoFloor";
import { CASINO_LEVELS } from "../CasinoBuilding";
import { PLAYER_RADIUS, WALL_RADIUS } from "../FloorLayout";
import { outlineContains } from "../FloorOutline";
import { doorwaySides, signOffset, spaceBeside, stoolPlaces, wallPanels } from "../FloorSurfaces";

const { rooms, doorways, obstacles } = CASINO_FLOOR;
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

describe("the space beside a point in a room", () => {
    const MOST = 2.2;

    it.each(CASINO_LEVELS.map((level) => [level.name, level.layout] as const))(
        "is enough on both sides of every sign on %s for what sticks out of it, and ends at the wall",
        (_name, layout) => {
            for (const { doorway, facing, path, room } of doorwaySides(layout)) {
                const out = signOffset(path) + 0.2;
                const from = { x: doorway.centre.x + facing.x * out, z: doorway.centre.z + facing.z * out };
                for (const way of [
                    { x: facing.z, z: -facing.x },
                    { x: -facing.z, z: facing.x },
                ]) {
                    const space = spaceBeside(room, from, way, MOST);
                    expect(space).toBeGreaterThan(1.4);
                    const after = (more: number) => ({
                        x: from.x + way.x * (space + more),
                        z: from.z + way.z * (space + more),
                    });
                    expect(outlineContains(room.outline, after(WALL_RADIUS - 0.01))).toBe(true);
                    expect(space === MOST || !outlineContains(room.outline, after(WALL_RADIUS + 0.06))).toBe(true);
                }
            }
        },
    );
});

describe.each(rooms.map((room) => [room.name, room] as const))("wall panels of the %s", (_name, room) => {
    const panels = wallPanels(CASINO_FLOOR, room);

    it("face into the room from the surface players bump against", () => {
        for (const { from, to, facings, bottom } of panels) {
            const middle = midpoint(from, to);
            const facing = midpoint(...facings);
            const clearanceAt = (out: number): number => {
                const point = { x: middle.x + facing.x * out, z: middle.z + facing.z * out };
                return Math.min(...obstacles.map((wall) => clearanceFrom(point, wall).distance));
            };
            expect(Math.hypot(facing.x, facing.z)).toBeCloseTo(1, 3);
            if (bottom === 0) {
                expect(clearanceAt(-WALL_RADIUS)).toBeCloseTo(-WALL_RADIUS, 2);
                expect(clearanceAt(0)).toBeLessThan(0.005);
            }
            // In a sharp corner a panel runs on into the other wall, where nobody sees it.
            const isBuried = clearanceAt(0) < -0.005;
            const inFront = { x: middle.x + facing.x * 0.1, z: middle.z + facing.z * 0.1 };
            expect(isBuried || outlineContains(room.outline, inFront)).toBe(true);
        }
    });

    it("leave each doorway open below its lintel", () => {
        const own = doorwaySides(CASINO_FLOOR).filter((side) => side.room === room);
        const lintels = panels.filter(({ bottom }) => bottom > 0);
        expect(lintels.length).toBeGreaterThanOrEqual(own.length);
        for (const { bottom, top } of lintels) {
            expect(bottom).toBe(DOOR_HEIGHT);
            expect(top).toBe(room.height);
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
    const everywhere = CASINO_LEVELS.flatMap(({ layout }) => layout.stations);

    it.each(everywhere.map((station) => [station.id, station] as const))(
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

    it("stand at every table and cabinet, but not at the round counter, nor where people play on their feet", () => {
        const without = everywhere.filter((station) => stoolPlaces(station).length === 0).map(({ id }) => id);
        expect(new Set(without.map((id) => id.replace(/-\d+$/, "")))).toEqual(
            new Set(["concierge", "pool", "darts", "craps"]),
        );
    });
});
