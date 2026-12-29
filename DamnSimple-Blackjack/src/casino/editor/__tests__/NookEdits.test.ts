import { nameOf, removeWhole } from "../MapEdits";
import { useTool } from "../MapTools";
import { NO_SNAP, dragPart } from "../PartMoves";
import { settingsOf } from "../PartSettings";
import { bendSide, cornersIn, divideSide, moveArea, moveCorner, moveSide, removeCorner, splitSide } from "../RoomEdits";
import { areaOf, CASINO, problemsIn } from "./casino";

const drawNook = (from: { x: number; z: number }, to: { x: number; z: number }, map = CASINO) =>
    useTool(map, { kind: "nook" }, from, to, NO_SNAP);

/** The casino with a nook round the table in the hall, from (2, 5) to (8, 11), and a divider on its south side. */
const WITH_NOOK = divideSide(drawNook({ x: 2, z: 5 }, { x: 8, z: 11 }).edit!.map, "nook-1", 0, true);

describe("a nook in the editor", () => {
    it("is drawn inside a room and starts with its look", () => {
        const { edit, label } = drawNook({ x: 2, z: 5 }, { x: 8, z: 11 });
        expect([label, edit?.selection]).toEqual(["Add nook", { kind: "nook", id: "nook-1" }]);
        expect(edit!.map.dressing.looks["nook-1"]).toEqual(CASINO.dressing.looks.hall);
        expect(problemsIn(edit!.map)).toEqual([]);
        const click = { x: 5, z: 4 };
        expect(areaOf(drawNook(click, click).edit!.map, "nook-1")).toBe(16);
        expect(drawNook({ x: 40, z: 40 }, { x: 44, z: 44 })).toMatchObject({
            edit: null,
            refusal: expect.stringContaining("inside a room"),
        });
    });

    it("changes shape without its room, and keeps its dividers", () => {
        const { rooms } = WITH_NOOK;
        const moved = moveSide(WITH_NOOK, "nook-1", 0, { x: 0, z: -1 });
        expect([areaOf(moved, "nook-1"), moved.rooms]).toEqual([42, rooms]);
        const split = splitSide(WITH_NOOK, "nook-1", 0);
        expect(cornersIn(split, "nook-1").map(({ divider }) => divider ?? false)).toEqual([
            true,
            true,
            false,
            false,
            false,
        ]);
        expect(cornersIn(removeCorner(split, "nook-1", 1), "nook-1")).toEqual(cornersIn(WITH_NOOK, "nook-1"));
        const bent = bendSide(WITH_NOOK, "nook-1", 0, 1);
        expect(cornersIn(bent, "nook-1")[0]).toEqual({ x: 2, z: 5, bend: 1, divider: true });
        expect(cornersIn(moveCorner(WITH_NOOK, "nook-1", 0, { x: 1, z: 5 }), "nook-1")[0].divider).toBe(true);
    });

    it("moves with its tables, and with its room", () => {
        const by = { x: 1, z: -1 };
        const own = dragPart(WITH_NOOK, { kind: "nook", id: "nook-1" }, { x: 0, z: 0 }, by, NO_SNAP);
        expect(cornersIn(own, "nook-1")[0]).toEqual({ x: 3, z: 4, divider: true });
        expect([own.stations[0].x, own.stations[0].z, own.rooms]).toEqual([6, 7, WITH_NOOK.rooms]);
        const withRoom = moveArea(WITH_NOOK, "hall", { x: -5, z: 0 });
        expect(cornersIn(withRoom, "nook-1")[0]).toEqual({ x: -3, z: 5, divider: true });
        expect(cornersIn(moveArea(WITH_NOOK, "lounge", by), "nook-1")).toEqual(cornersIn(WITH_NOOK, "nook-1"));
    });

    it("goes away alone, or with its room", () => {
        const alone = removeWhole(WITH_NOOK, { kind: "nook", id: "nook-1" })!.map;
        expect(alone).toEqual(CASINO);
        const { map } = removeWhole(WITH_NOOK, { kind: "room", id: "hall" })!;
        expect([map.nooks, Object.keys(map.dressing.looks)]).toEqual([[], ["lounge"]]);
    });

    it("has a name, a ceiling, dividers and a look to set", () => {
        const part = { kind: "nook", id: "nook-1" } as const;
        expect(nameOf(WITH_NOOK, part)).toBe("Nook 1");
        const type = (label: string, value: number) => {
            const setting = settingsOf(WITH_NOOK, part).find((candidate) => candidate.label.startsWith(label))!;
            return (setting.set as (typed: number) => typeof CASINO)(value);
        };
        expect(type("Own Ceiling", 3).nooks[0].height).toBe(3);
        expect(type("Own Ceiling", 0).nooks[0].height).toBeUndefined();
        expect(type("Own Ceiling", -1)).toBe(WITH_NOOK);
        expect(settingsOf(WITH_NOOK, part).map(({ label }) => label)).toContain("Wallpaper");
        const sides = [0, 1].map((index) => settingsOf(WITH_NOOK, { kind: "side", id: "nook-1", index }).at(-1));
        expect(sides).toEqual([
            expect.objectContaining({ label: "Divider", value: "low" }),
            expect.objectContaining({ label: "Divider", value: "" }),
        ]);
        expect(settingsOf(WITH_NOOK, { kind: "side", id: "hall", index: 0 }).at(-1)?.label).toBe("Bend");
    });
});
