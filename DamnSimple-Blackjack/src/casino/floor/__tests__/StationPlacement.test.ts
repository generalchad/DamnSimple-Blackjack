import { DEALER_EDGE_DEPTH, DEALER_EDGE_Z, RAIL_OUTER_RADIUS, TABLE_ARC_CENTRE_Z } from "../../../Constants";
import { distanceBetween, FloorPoint, headingVector } from "../FloorGeometry";
import { CASINO_FLOOR } from "../CasinoFloor";
import { FloorStation } from "../FloorLayout";
import { placeTable, SCENE_UNITS_PER_METRE, TABLE_TOP_HEIGHT } from "../StationPlacement";

const PLAYER_EDGE_Z = TABLE_ARC_CENTRE_Z + RAIL_OUTER_RADIUS;
const BACK_EDGE_Z = DEALER_EDGE_Z - DEALER_EDGE_DEPTH / 2;

const tables = CASINO_FLOOR.stations.filter(({ kind }) => kind === "blackjack" || kind === "cho-han");

/** Where a spot measured from the table lands on the floor plan, in metres. */
function onFloor(station: FloorStation, x: number, z: number): FloorPoint {
    const placement = placeTable(station);
    const forward = headingVector(placement.rotationY);
    const right = headingVector(placement.rotationY + Math.PI / 2);
    return {
        x: (placement.x + right.x * x + forward.x * z) / SCENE_UNITS_PER_METRE,
        z: (placement.z + right.z * x + forward.z * z) / SCENE_UNITS_PER_METRE,
    };
}

it("covers tables that face both ways", () => {
    expect(new Set(tables.map(({ heading }) => heading)).size).toBe(2);
});

describe.each(tables.map((station) => [station.id, station] as const))("placeTable for %s", (_id, station) => {
    it("turns the players' side toward the spot where a player walks up", () => {
        const playerSide = distanceBetween(onFloor(station, 0, PLAYER_EDGE_Z), station.approach);
        const dealerSide = distanceBetween(onFloor(station, 0, BACK_EDGE_Z), station.approach);
        expect(playerSide).toBeLessThan(1);
        expect(dealerSide).toBeGreaterThan(playerSide + 1);
    });

    it("has a player at the middle seat look the way the station faces", () => {
        const eye = onFloor(station, 0, PLAYER_EDGE_Z);
        const dealer = onFloor(station, 0, BACK_EDGE_Z);
        const length = distanceBetween(eye, dealer);
        const facing = headingVector(station.heading);
        expect((dealer.x - eye.x) / length).toBeCloseTo(facing.x, 9);
        expect((dealer.z - eye.z) / length).toBeCloseTo(facing.z, 9);
    });

    it("stands the table top at table height", () => {
        expect(placeTable(station).y / SCENE_UNITS_PER_METRE).toBeCloseTo(TABLE_TOP_HEIGHT, 9);
    });
});

it("draws the Blackjack table no bigger than the room the floor plan gives it", () => {
    const { footprint } = tables[0];
    if (footprint.kind !== "capsule") {
        throw new Error("A card table is a capsule");
    }
    const depth = footprint.radius * 2;
    const length = distanceBetween(footprint.from, footprint.to) + depth;
    expect((RAIL_OUTER_RADIUS * 2) / SCENE_UNITS_PER_METRE).toBeLessThanOrEqual(length);
    expect((PLAYER_EDGE_Z - BACK_EDGE_Z) / SCENE_UNITS_PER_METRE).toBeLessThanOrEqual(depth);
});
