import { CasinoMap, MapStation, readCasinoMap } from "../../floor/CasinoMap";
import { outlineContains } from "../../floor/FloorOutline";
import { layOutFloor } from "../../floor/FloorLayout";
import { clearanceFrom, distanceBetween, headingVector } from "../../floor/FloorGeometry";
import shapes from "../../floor/__tests__/fixtures/map-shapes.json";
import { STATION_KINDS, StationKindId } from "../../floor/StationKinds";
import { linesOfPart, outlineOfStation, placeOfPart, svgPath } from "../PartOutlines";

const MAP: CasinoMap = readCasinoMap(shapes);
const KINDS = Object.keys(STATION_KINDS) as StationKindId[];

const stationOf = (kind: StationKindId, heading: number): MapStation => ({ id: "it", kind, x: 3, z: -2, heading });

/** A cabinet only stands square to the walls. */
const headingsOf = (kind: StationKindId) => (STATION_KINDS[kind].space.shape === "table" ? [0, 90, 215] : [0, 90, 180]);

describe("the outline of a part of the map", () => {
    it.each(KINDS.flatMap((kind) => headingsOf(kind).map((heading) => [kind, heading] as const)))(
        "goes round the space that a %s turned by %i takes up",
        (kind, heading) => {
            const station = stationOf(kind, heading);
            const { sides } = outlineOfStation(station);
            const map = { ...MAP, stations: [station] };
            const placed = layOutFloor(map).layout.stations[0];
            // The layout is what players bump into.
            sides.forEach((side) => expect(clearanceFrom(side.from, placed.footprint).distance).toBeCloseTo(0, 5));
            expect(outlineContains(outlineOfStation(station), station)).toBe(true);
        },
    );

    it("leaves the space it is asked for", () => {
        const station = stationOf("slots-video", 0);
        const [near, far] = [outlineOfStation(station), outlineOfStation(station, 0.5)];
        expect(far.bounds.maxX - near.bounds.maxX).toBeCloseTo(0.5);
        expect(near.bounds.minZ - far.bounds.minZ).toBeCloseTo(0.5);
    });

    it("is there for rooms and stations, and not for what is gone", () => {
        const [room] = MAP.rooms;
        expect(linesOfPart(MAP, { kind: "room", id: room.id })).toHaveLength(room.outline.length);
        expect(linesOfPart(MAP, { kind: "station", id: MAP.stations[0].id })).not.toEqual([]);
        expect(linesOfPart(MAP, { kind: "side", id: room.id, index: 0 })).toHaveLength(1);
        expect(linesOfPart(MAP, { kind: "corner", id: room.id, index: 0 })).not.toEqual([]);
        expect(linesOfPart(MAP, { kind: "doorway", index: 0 })).toHaveLength(1);
        expect(linesOfPart(MAP, { kind: "room", id: "gone" })).toEqual([]);
        expect(linesOfPart(MAP, { kind: "corner", id: room.id, index: 99 })).toEqual([]);
        expect(linesOfPart(MAP, { kind: "station", id: "gone" })).toEqual([]);
        expect(placeOfPart(MAP, { kind: "doorway", index: 99 })).toBeNull();
    });

    it("turns the front of a cabinet with it", () => {
        const { sides } = outlineOfStation(stationOf("slots-video", 90));
        const ahead = headingVector(Math.PI / 2);
        const back = { x: (sides[2].from.x + sides[2].to.x) / 2, z: (sides[2].from.z + sides[2].to.z) / 2 };
        expect(distanceBetween(back, { x: 3, z: -2 })).toBeGreaterThan(0);
        expect((back.x - 3) * ahead.x + (back.z + 2) * ahead.z).toBeGreaterThan(0);
    });
});

describe("drawing paths as SVG", () => {
    it("joins sides that follow each other, and starts again after a gap", () => {
        const [first, second, third] = outlineOfStation(stationOf("slots-video", 0)).sides;
        expect(svgPath([first, second]).match(/M/g)).toHaveLength(1);
        expect(svgPath([first, third]).match(/M/g)).toHaveLength(2);
    });

    it("draws a round table as two half circles", () => {
        const path = svgPath(outlineOfStation(stationOf("concierge", 0)).sides);
        expect(path).toMatch(/^M[^LA]+A[^LA]+A[^LA]+$/);
    });
});
