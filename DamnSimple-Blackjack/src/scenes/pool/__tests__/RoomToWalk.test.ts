import { CASINO_LEVELS } from "../../../casino/floor/CasinoBuilding";
import { outlineContains } from "../../../casino/floor/FloorOutline";
import { placeTable, SCENE_UNITS_PER_METRE } from "../../../casino/floor/StationPlacement";
import type { FlatVector } from "../../../casino/motion/FlatSurface";
import { AMERICAN_TABLE } from "../../../games/pool/rules/PoolTable";
import { FARTHEST_FEET } from "../../cues/TableWalk";
import { cueTableOf } from "../PoolTableEdge";

/** The camera behind a player stays this near to the table. */
const FARTHEST_CAMERA = 2.05;
const { edge } = cueTableOf(AMERICAN_TABLE);

/** Places all round a table, as far away as asked, on the table's own plan. */
function ringAround(gap: number): FlatVector[] {
    const [x, z] = [edge.halfLength + gap, edge.halfWidth + gap];
    const shares = Array.from({ length: 21 }, (_, index) => index / 10 - 1);
    return shares.flatMap((share) => [
        { x: share * edge.halfLength, z },
        { x: share * edge.halfLength, z: -z },
        { x, z: share * edge.halfWidth },
        { x: -x, z: share * edge.halfWidth },
    ]);
}

const tables = CASINO_LEVELS.flatMap(({ layout }) =>
    layout.stations.filter(({ kind }) => kind === "pool").map((station) => ({ id: station.id, station, layout })),
);

it("has pool tables", () => {
    expect(tables.length).toBeGreaterThan(0);
});

it.each(tables)("leaves room to walk all round $id, and for the camera behind the player", ({ station, layout }) => {
    const { x: middleX, z: middleZ, rotationY } = placeTable(station);
    const room = layout.rooms.find(({ id }) => id === station.roomId)!;
    const onFloor = ({ x, z }: FlatVector): FlatVector => ({
        x: middleX / SCENE_UNITS_PER_METRE + x * Math.cos(rotationY) + z * Math.sin(rotationY),
        z: middleZ / SCENE_UNITS_PER_METRE - x * Math.sin(rotationY) + z * Math.cos(rotationY),
    });
    for (const gap of [FARTHEST_FEET, FARTHEST_CAMERA]) {
        const outside = ringAround(gap).filter((place) => !outlineContains(room.outline, onFloor(place)));
        expect(outside).toEqual([]);
    }
    const others = layout.stations.filter(({ id, roomId }) => id !== station.id && roomId === station.roomId);
    for (const place of ringAround(FARTHEST_FEET).map(onFloor)) {
        for (const { centre } of others) {
            expect(Math.hypot(centre.x - place.x, centre.z - place.z)).toBeGreaterThan(edge.halfWidth);
        }
    }
});
