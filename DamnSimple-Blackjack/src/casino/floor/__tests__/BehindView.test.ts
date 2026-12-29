import { BehindView } from "../BehindView";
import { CASINO_LEVELS } from "../CasinoBuilding";
import { clearanceFrom, distanceBetween, headingVector } from "../FloorGeometry";
import { FloorRoom, WALL_RADIUS } from "../FloorLayout";
import { outlineContains } from "../FloorOutline";
import { thickened } from "../FloorPath";

const { layout } = CASINO_LEVELS[1];
const walls = layout.rooms.flatMap((room) => room.walls.map((path) => thickened(path, WALL_RADIUS)));

const widthOf = ({ outline: { bounds } }: FloorRoom): number =>
    Math.min(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);

describe("the view from behind", () => {
    it("never looks through a wall from anywhere that a player stops, whichever way they face", () => {
        let shown = 0;
        for (const { approach } of layout.stations) {
            for (let turn = 0; turn < 24; turn++) {
                const place = new BehindView(layout).placeBehind(approach, (turn * Math.PI) / 12, 10);
                if (place === null) {
                    continue;
                }
                shown += 1;
                expect(layout.rooms.some(({ outline }) => outlineContains(outline, place))).toBe(true);
                expect(Math.min(...walls.map((wall) => clearanceFrom(place, wall).distance))).toBeGreaterThan(0.2);
            }
        }
        expect(shown).toBeGreaterThan(layout.stations.length * 12);
    });

    it("stands behind the player and to their right, and comes out to there gently", () => {
        const view = new BehindView(layout);
        const [{ outline }] = [...layout.rooms].sort((a, b) => widthOf(b) - widthOf(a));
        const { minX, maxX, minZ, maxZ } = outline.bounds;
        const middle = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
        const ahead = headingVector(0.4);
        expect(view.placeBehind(middle, 0.4, 0)).toBeNull();
        const soon = view.placeBehind(middle, 0.4, 0.2)!;
        const later = view.placeBehind(middle, 0.4, 10)!;
        expect(distanceBetween(soon, middle)).toBeLessThan(distanceBetween(later, middle) - 0.3);
        const [x, z] = [later.x - middle.x, later.z - middle.z];
        expect(x * ahead.x + z * ahead.z).toBeLessThan(-1.5);
        expect(x * ahead.z - z * ahead.x).toBeGreaterThan(0.3);
    });
});
