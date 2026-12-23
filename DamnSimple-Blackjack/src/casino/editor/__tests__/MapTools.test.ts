import { CHOOSE, useTool } from "../MapTools";
import { NO_SNAP } from "../PartMoves";
import { cornersIn } from "../RoomEdits";
import { areaOf, CASINO } from "./casino";

const SNAP = { reach: 0.3 };

describe("the tools that add to a map", () => {
    it("draw a room from corner to corner, drawn to the walls that are there", () => {
        const { edit } = useTool(CASINO, { kind: "room" }, { x: 20.2, z: 0.1 }, { x: 26.1, z: 5.1 }, SNAP);
        expect(edit?.selection).toEqual({ kind: "room", id: "room-1" });
        expect(cornersIn(edit!.map, "room-1")).toEqual([
            { x: 20, z: 0 },
            { x: 26, z: 0 },
            { x: 26, z: 5 },
            { x: 20, z: 5 },
        ]);
    });

    it("draw a round room from its middle, and give a click a room of a good size", () => {
        const from = { x: 40, z: 0 };
        const round = useTool(CASINO, { kind: "round-room" }, from, { x: 43, z: 4 }, NO_SNAP);
        expect(areaOf(round.edit!.map, "room-1")).toBeCloseTo(Math.PI * 25, 0);
        const clicked = useTool(CASINO, { kind: "room" }, from, from, SNAP);
        expect(areaOf(clicked.edit!.map, "room-1")).toBe(64);
    });

    it("add a doorway near a shared wall, and say what is wrong anywhere else", () => {
        const near = { x: 9, z: 9 };
        const { edit } = useTool(CASINO, { kind: "doorway" }, near, near, SNAP);
        expect(edit?.map.doorways[1]).toEqual({ x: 10, z: 9, width: 2.5 });
        expect(edit?.selection).toEqual({ kind: "doorway", index: 1 });
        const far = { x: 3, z: 3 };
        const refused = useTool(CASINO, { kind: "doorway" }, far, far, SNAP);
        expect([refused.edit, refused.refusal]).toEqual([null, expect.stringContaining("both sides")]);
        expect(useTool(CASINO, { kind: "room" }, far, far, SNAP).edit).toBeNull();
    });

    it("add a station in line with others", () => {
        const place = { x: 5.2, z: 3.1 };
        const { edit, label } = useTool(CASINO, { kind: "station", station: "sic-bo" }, place, place, SNAP);
        expect(label).toBe("Add Sic Bo");
        expect(edit?.map.stations.at(-1)).toEqual({ id: "sic-bo-1", kind: "sic-bo", x: 5, z: 3, heading: 0 });
    });

    it("add nothing while choosing", () => {
        expect(useTool(CASINO, CHOOSE, { x: 0, z: 0 }, { x: 9, z: 9 }, SNAP).edit).toBeNull();
    });
});
