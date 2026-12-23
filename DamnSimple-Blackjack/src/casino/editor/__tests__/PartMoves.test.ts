import { MapPart, stationIn } from "../MapEdits";
import { bendTo, dragPart, NO_SNAP, nudgePart } from "../PartMoves";
import { cornersIn, moveRoom } from "../RoomEdits";
import { CASINO } from "./casino";

const TABLE: MapPart = { kind: "station", id: "blackjack-1" };
const CABINET: MapPart = { kind: "station", id: "slots-video-4" };
const SNAP = { reach: 0.3 };
const HERE = { x: 0, z: 0 };

const placeAfter = (part: MapPart, x: number, z: number, snap = SNAP) => {
    const station = stationIn(dragPart(CASINO, part, HERE, { x, z }, snap), part)!;
    return [station.x, station.z];
};

describe("dragging a part of the map", () => {
    it("lands on the grid, or anywhere without snapping", () => {
        expect(placeAfter(TABLE, 1.1, -3.3)).toEqual([6, 4.75]);
        expect(placeAfter(TABLE, 1.112, -3.3, NO_SNAP)).toEqual([6.11, 4.7]);
    });

    it("draws a station into line with another, and its edge to a wall", () => {
        // Half the cabinet, half the wall, and a gap.
        expect(placeAfter(CABINET, 0, 0.45)[1]).toBeCloseTo(12 - 0.4 - 0.15 - 0.1);
        expect(placeAfter(CABINET, -9.8, -5)[0]).toBe(5);
    });

    it("does not draw a station to a wall that it is not beside", () => {
        expect(placeAfter(TABLE, 0, -1.6)).toEqual([5, 6.5]);
    });

    it("draws a corner to another room's", () => {
        const apart = moveRoom(CASINO, "lounge", { x: 1, z: 0 });
        const map = dragPart(apart, { kind: "corner", id: "lounge", index: 0 }, HERE, { x: -0.8, z: 0.1 }, SNAP);
        expect(cornersIn(map, "lounge")[0]).toEqual({ x: 10, z: 0 });
    });

    it("draws a whole room to its neighbour", () => {
        const apart = moveRoom(CASINO, "lounge", { x: 1.37, z: 0.2 });
        const map = dragPart(apart, { kind: "room", id: "lounge" }, HERE, { x: -1.2, z: 0 }, SNAP);
        expect(cornersIn(map, "lounge")).toEqual(cornersIn(CASINO, "lounge"));
    });

    it("moves a side only straight in or out", () => {
        const map = dragPart(CASINO, { kind: "side", id: "hall", index: 3 }, HERE, { x: -1, z: 5 }, SNAP);
        expect(cornersIn(map, "hall")[0]).toEqual({ x: -1, z: 0 });
    });

    it("slides a doorway along its wall, not past the end, and draws it to the middle", () => {
        const slide = (z: number) =>
            dragPart(CASINO, { kind: "doorway", index: 0 }, HERE, { x: 0.7, z }, SNAP).doorways[0];
        expect(slide(1)).toEqual({ x: 10, z: 4, width: 2.5 });
        expect(slide(50).z).toBe(10.75);
        expect(slide(3.1).z).toBe(6);
    });

    it("nudges by exactly the step", () => {
        expect(stationIn(nudgePart(CASINO, TABLE, { x: 0.1, z: 0 }), TABLE)?.x).toBe(5.1);
    });

    it("does nothing to what is not there", () => {
        const gone: MapPart[] = [
            { kind: "station", id: "gone" },
            { kind: "room", id: "gone" },
            { kind: "corner", id: "hall", index: 9 },
            { kind: "side", id: "hall", index: 9 },
            { kind: "doorway", index: 9 },
        ];
        gone.forEach((part) => expect(nudgePart(CASINO, part, { x: 1, z: 1 })).toBe(CASINO));
    });
});

describe("pulling a side into a curve", () => {
    const bend = (x: number, z: number, snap = SNAP) =>
        bendTo(CASINO, { kind: "side", id: "hall", index: 0 }, { x, z }, snap);

    it("bends out of the room or into it, as far as it is pulled", () => {
        expect(bend(5, -1.5)).toBeCloseTo(1.5);
        expect(bend(5, 1.5)).toBeCloseTo(-1.5);
    });

    it("is drawn to straight and to half a circle", () => {
        expect(bend(5, 0.2)).toBeCloseTo(0);
        expect(bend(5, -4.8)).toBeCloseTo(5);
        expect(bend(5, 0.2, NO_SNAP)).toBeCloseTo(-0.2);
    });
});
