import { CASINO_LEVELS } from "../CasinoBuilding";
import { clearanceFrom, FloorPoint, headingVector } from "../FloorGeometry";
import { FloorLayout, WALL_RADIUS } from "../FloorLayout";
import { canStandAt } from "../FloorMovement";
import { outlineContains } from "../FloorOutline";
import { thickened } from "../FloorPath";
import { isOutdoors } from "../FloorSurfaces";
import { roomsSeenFrom } from "../RoomSight";

const LEVELS = CASINO_LEVELS.slice(0, 2).map(({ name, layout }) => [name, layout] as const);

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
            const seen = roomsSeenFrom(layout, eye);
            return [...roomsHitFrom(layout, eye)].filter((id) => !seen.has(id)).map((id) => ({ eye, id }));
        });
        expect(missing).toEqual([]);
    });

    it.each(LEVELS)("leaves most rooms out from most places: %s", (_name, layout) => {
        const counts = scatteredPlaces(layout, 60).map((eye) => roomsSeenFrom(layout, eye).size);
        const average = counts.reduce((sum, count) => sum + count, 0) / counts.length;
        expect(average).toBeLessThan(layout.rooms.length * 0.7);
    });

    it("sees every room from somewhere outside, as the map editor does from above", () => {
        const [, layout] = LEVELS[0];
        expect(roomsSeenFrom(layout, { x: 500, z: 500 }).size).toBe(layout.rooms.length);
    });
});
