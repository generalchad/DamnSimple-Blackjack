import { CASINO_LEVELS } from "../CasinoBuilding";
import { clearanceFrom, FloorPoint, headingVector } from "../FloorGeometry";
import { FloorLayout, WALL_RADIUS } from "../FloorLayout";
import { canStandAt } from "../FloorMovement";
import { outlineContains } from "../FloorOutline";
import { isTouching, thickened } from "../FloorPath";
import { doorwaySides, isOutdoors } from "../FloorSurfaces";
import { placeOfSign, placeOfStation, sightFrom } from "../RoomSight";

const LEVELS = CASINO_LEVELS.map(({ name, layout }) => [name, layout] as const);

/** Places to stand all over a floor, the same ones on every run. */
function scatteredPlaces(layout: FloorLayout, count: number): FloorPoint[] {
    const bounds = layout.rooms.map(({ outline }) => outline.bounds);
    const [minX, minZ] = [Math.min(...bounds.map((b) => b.minX)), Math.min(...bounds.map((b) => b.minZ))];
    const [maxX, maxZ] = [Math.max(...bounds.map((b) => b.maxX)), Math.max(...bounds.map((b) => b.maxZ))];
    const places: FloorPoint[] = [];
    for (let i = 1; places.length < count; i++) {
        const point = {
            x: minX + (maxX - minX) * ((i * 0.7548776662) % 1),
            z: minZ + (maxZ - minZ) * ((i * 0.5698402909) % 1),
        };
        if (canStandAt(layout, point)) places.push(point);
    }
    return places;
}

/** The rooms that straight lines of sight from a place get to before a wall stops them. */
function roomsHitFrom(layout: FloorLayout, eye: FloorPoint): Set<string> {
    // A player looks over hedges and fences.
    const walls = layout.rooms
        .filter((room) => !isOutdoors(room))
        .flatMap((room) => room.walls.map((path) => thickened(path, WALL_RADIUS)));
    const hit = new Set<string>();
    for (let ray = 0; ray < 180; ray++) {
        const ahead = headingVector((ray * Math.PI) / 90);
        for (let along = 0; along < 60;) {
            const point = { x: eye.x + ahead.x * along, z: eye.z + ahead.z * along };
            const gap = Math.min(...walls.map((wall) => clearanceFrom(point, wall).distance));
            if (gap <= 0) break;
            layout.rooms.filter(({ outline }) => outlineContains(outline, point)).forEach(({ id }) => hit.add(id));
            along += Math.max(gap, 0.05);
        }
    }
    return hit;
}

describe("the rooms a player can see", () => {
    it.each(LEVELS)("leaves out none that a line of sight reaches: %s", (_name, layout) => {
        const missing = scatteredPlaces(layout, 60).flatMap((eye) => {
            const seen = sightFrom(layout, eye).rooms;
            return [...roomsHitFrom(layout, eye)].filter((id) => !seen.has(id)).map((id) => ({ eye, id }));
        });
        expect(missing).toEqual([]);
    });

    it.each(LEVELS)("leaves most rooms out from most places: %s", (_name, layout) => {
        const counts = scatteredPlaces(layout, 60).map((eye) => sightFrom(layout, eye).rooms.size);
        const average = counts.reduce((sum, count) => sum + count, 0) / counts.length;
        expect(average).toBeLessThan(layout.rooms.length * 0.7);
    });

    it.each(LEVELS)("leaves out no table with a clear line to its middle: %s", (_name, layout) => {
        const walls = layout.rooms
            .filter((room) => !isOutdoors(room))
            .flatMap((room) => room.walls.map((path) => thickened(path, WALL_RADIUS)));
        const missing = scatteredPlaces(layout, 40).flatMap((eye) => {
            const sight = sightFrom(layout, eye);
            return layout.stations
                .filter((station) => !sight.sees(placeOfStation(station)))
                .filter(({ centre }) => {
                    const line = { kind: "capsule", from: eye, to: centre, radius: 0.01 } as const;
                    return !walls.some((wall) => isTouching(line, wall));
                })
                .map(({ id }) => ({ eye, id }));
        });
        expect(missing).toEqual([]);
    });

    it("leaves out tables beside the view through a doorway, and signs seen from behind", () => {
        const [, layout] = LEVELS[1];
        const eye = layout.spawn.position;
        const sight = sightFrom(layout, eye);
        const inSight = layout.stations.filter((station) => sight.sees(placeOfStation(station)));
        const inRooms = layout.stations.filter(({ roomId }) => sight.rooms.has(roomId));
        expect(inSight.length).toBeLessThan(inRooms.length / 2);
        const [front, back] = doorwaySides(layout).filter(({ doorway }) => doorway.roomIds.includes("entrance"));
        expect([front, back].map((side) => sight.sees(placeOfSign(side)))).toEqual(
            [front, back].map(({ room }) => room.id === "entrance"),
        );
    });

    it("does not depend on how a place in line with a wall was rounded", () => {
        const [, layout] = LEVELS[1];
        for (const { centre } of layout.doorways) {
            const [exact, beside] = [0, 1e-9].map((off) =>
                [...sightFrom(layout, { x: centre.x + off, z: centre.z + off }).rooms].sort(),
            );
            expect(beside).toEqual(exact);
        }
    });

    it("sees every room from somewhere outside, as the map editor does from above", () => {
        const [, layout] = LEVELS[0];
        expect(sightFrom(layout, { x: 500, z: 500 }).rooms.size).toBe(layout.rooms.length);
    });
});
