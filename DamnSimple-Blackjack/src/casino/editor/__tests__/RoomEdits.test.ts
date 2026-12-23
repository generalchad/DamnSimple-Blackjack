import { distanceBetween } from "../../floor/FloorGeometry";
import { removeWhole } from "../MapEdits";
import {
    addRoom,
    bendSide,
    boxBetween,
    changeRoom,
    circleRound,
    cornersIn,
    fitRoom,
    moveCorner,
    moveRoom,
    moveSide,
    removeCorner,
    removeSide,
    setSideLength,
    splitSide,
} from "../RoomEdits";
import { areaOf, CASINO, problemsIn } from "./casino";

/** The hall's wall to the lounge runs from its second corner to its third. */
const SHARED = 1;
/** The lounge's copy of it runs from its fourth corner back to its first. */
const LOUNGE_COPY = 3;

describe("changing the outline of a room", () => {
    it("starts from a casino with nothing wrong", () => {
        expect(problemsIn(CASINO)).toEqual([]);
    });

    it("moves a shared wall for both rooms, and the doorway with it", () => {
        const map = moveSide(CASINO, "hall", SHARED, { x: 1.5, z: 0 });
        expect([areaOf(map, "hall"), areaOf(map, "lounge")]).toEqual([138, 102]);
        expect(map.doorways).toEqual([{ x: 11.5, z: 3, width: 2.5 }]);
        expect(problemsIn(map)).toEqual([]);
    });

    it("keeps a corner that two rooms share in one place, and the doorway on the slanted wall", () => {
        const map = moveCorner(CASINO, "hall", 2, { x: 12, z: 12 });
        expect(cornersIn(map, "lounge")[LOUNGE_COPY]).toEqual({ x: 12, z: 12 });
        expect(map.doorways[0].x).toBeCloseTo(10.5, 3);
        expect(problemsIn(map)).toEqual([]);
    });

    it("bends both copies of a wall, one outwards and one inwards", () => {
        const map = bendSide(CASINO, "hall", SHARED, 2);
        expect([cornersIn(map, "hall")[SHARED].bend, cornersIn(map, "lounge")[LOUNGE_COPY].bend]).toEqual([2, -2]);
        expect(map.doorways[0].x).toBeGreaterThan(11);
        expect(problemsIn(map)).toEqual([]);
        expect(cornersIn(bendSide(map, "hall", SHARED, 0), "lounge")).toEqual(cornersIn(CASINO, "lounge"));
    });

    it("never bends a side by more than half a circle", () => {
        expect(cornersIn(bendSide(CASINO, "hall", 0, 99), "hall")[0].bend).toBe(5);
    });

    it.each([0, 2])(
        "splits a side bent by %i for both rooms without changing its shape, and joins it again",
        (bend) => {
            const bent = bendSide(CASINO, "hall", SHARED, bend);
            const split = splitSide(bent, "hall", SHARED);
            expect([cornersIn(split, "hall").length, cornersIn(split, "lounge").length]).toEqual([5, 5]);
            expect(areaOf(split, "hall")).toBeCloseTo(areaOf(bent, "hall"), 1);
            expect(problemsIn(split)).toEqual([]);
            const joined = removeCorner(split, "hall", SHARED + 1);
            expect(cornersIn(joined, "lounge")).toHaveLength(4);
            expect(cornersIn(joined, "hall")[SHARED].bend ?? 0).toBeCloseTo(bend, 2);
            expect(problemsIn(joined)).toEqual([]);
        },
    );

    it("cuts off a corner, or takes a side away", () => {
        expect(areaOf(removeCorner(CASINO, "hall", 0), "hall")).toBe(60);
        expect(areaOf(removeSide(CASINO, "hall", 0), "hall")).toBe(60);
    });

    it("makes a side a certain length", () => {
        const map = setSideLength(CASINO, "lounge", 0, 8);
        expect(cornersIn(map, "lounge")[1]).toEqual({ x: 18, z: 0 });
    });

    it.each([
        ["moving a corner onto the next", () => moveCorner(CASINO, "hall", 0, { x: 0, z: 12 })],
        ["a side with no length", () => setSideLength(CASINO, "hall", 0, 0)],
        ["squeezing a room flat", () => moveSide(CASINO, "hall", 0, { x: 0, z: 12 })],
        ["a side that is not there", () => bendSide(CASINO, "hall", 9, 1)],
        ["a name of spaces", () => changeRoom(CASINO, "hall", { name: "  " })],
    ])("leaves the map as it was for %s", (_what, edit) => {
        expect(edit()).toBe(CASINO);
    });

    it("leaves a round room its two corners", () => {
        const round = addRoom(CASINO, circleRound({ x: 40, z: 0 }, 5))!.map;
        expect(removeCorner(round, "room-1", 0)).toBe(round);
        expect(areaOf(round, "room-1")).toBeCloseTo(Math.PI * 25, 0);
    });

    it("moves a room with all that is in it, and leaves its neighbour alone", () => {
        const map = moveRoom(CASINO, "lounge", { x: 3, z: 1 });
        expect(cornersIn(map, "lounge")[0]).toEqual({ x: 13, z: 1 });
        expect(cornersIn(map, "hall")).toEqual(cornersIn(CASINO, "hall"));
        expect(map.stations.map(({ x, z }) => [x, z])).toEqual([
            [5, 8],
            [18, 12],
        ]);
        expect(moveRoom(CASINO, "hall", { x: -1, z: 0 }).spawn.x).toBe(4);
    });

    it("takes away a room with its table, doorway and look, but not the last one", () => {
        const { map } = removeWhole(CASINO, { kind: "room", id: "lounge" })!;
        expect([map.rooms.length, map.doorways.length, map.stations.length]).toEqual([1, 0, 1]);
        expect(Object.keys(map.dressing.looks)).toEqual(["hall"]);
        expect(problemsIn(map)).toEqual([]);
        expect(removeWhole(map, { kind: "room", id: "hall" })).toBeNull();
    });
});

describe("adding a room", () => {
    it("leaves one drawn apart from the others as it is", () => {
        const { map, selection } = addRoom(CASINO, boxBetween({ x: 30, z: 5 }, { x: 24, z: 0 }))!;
        expect(selection).toEqual({ kind: "room", id: "room-1" });
        expect(areaOf(map, "room-1")).toBe(30);
        // Nothing leads there yet.
        expect(problemsIn(map)).toEqual(['room "room-1" cannot be walked to from the entrance']);
        expect(map.dressing.looks["room-1"]).toEqual(map.dressing.looks.lounge);
    });

    it("cuts one drawn over another so that it ends at the wall", () => {
        const { map } = addRoom(CASINO, boxBetween({ x: 4, z: 9 }, { x: 8, z: 16 }))!;
        expect(cornersIn(map, "room-1")).toHaveLength(4);
        expect(areaOf(map, "room-1")).toBeCloseTo(16);
    });

    it("gives a round one a flat wall where it meets a straight one", () => {
        const { map } = addRoom(CASINO, circleRound({ x: 23, z: 6 }, 5))!;
        const corners = cornersIn(map, "room-1");
        const flat = corners.filter(({ bend = 0 }) => bend === 0);
        expect(flat).toHaveLength(1);
        // The circle is 3 m from the wall and 5 m wide, so 4 m of wall are inside it on either side.
        expect(corners.map(({ x, z }) => distanceBetween({ x, z }, { x: 23, z: 6 }).toFixed(2))).toEqual(
            corners.map(() => "5.00"),
        );
        expect(
            corners
                .filter(({ x }) => x === 20)
                .map(({ z }) => z)
                .sort((a, b) => a - b),
        ).toEqual([2, 10]);
        expect(problemsIn(map)).toEqual(['room "room-1" cannot be walked to from the entrance']);
    });

    it("follows the curve of a round room", () => {
        const round = addRoom(CASINO, circleRound({ x: 30, z: 6 }, 5))!.map;
        const { map } = addRoom(round, boxBetween({ x: 32, z: 2 }, { x: 40, z: 10 }))!;
        expect(cornersIn(map, "room-2").filter(({ bend = 0 }) => bend < 0)).toHaveLength(1);
        expect(problemsIn(map).filter((problem) => problem.includes("overlaps"))).toEqual([]);
    });

    it("fills a gap between two rooms", () => {
        const apart = moveRoom(CASINO, "lounge", { x: 6, z: 0 });
        const { map } = addRoom(apart, boxBetween({ x: 8, z: 2 }, { x: 18, z: 6 }))!;
        expect(areaOf(map, "room-1")).toBeCloseTo(24);
    });

    it("keeps the larger piece of a room that another cuts in two", () => {
        const { map } = addRoom(CASINO, boxBetween({ x: -2, z: 4 }, { x: 25, z: 8 }))!;
        expect(areaOf(map, "room-1")).toBeCloseTo(20);
    });

    it("is not possible inside another room, or too small", () => {
        expect(addRoom(CASINO, boxBetween({ x: 2, z: 2 }, { x: 5, z: 5 }))).toBeNull();
        expect(addRoom(CASINO, boxBetween({ x: 30, z: 0 }, { x: 30.1, z: 5 }))).toBeNull();
    });

    it("fits a moved room to its new neighbours, and leaves one that fits alone", () => {
        const over = moveRoom(CASINO, "lounge", { x: -2, z: 0 });
        expect(problemsIn(over).join()).toContain("overlaps");
        const fitted = fitRoom(over, "lounge")!;
        expect(areaOf(fitted, "lounge")).toBeCloseTo(96);
        expect(problemsIn(fitted).join()).not.toContain("overlaps");
        expect(cornersIn(fitRoom(CASINO, "lounge")!, "lounge")).toEqual(cornersIn(CASINO, "lounge"));
    });
});
