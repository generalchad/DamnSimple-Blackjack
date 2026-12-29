import { addStation, countBeside, hasPart, isSamePart, MapPart, nameOf, stationIn, turnStation } from "../MapEdits";
import { actionsOf, settingsOf } from "../PartSettings";
import { addRoom, circleRound, cornersIn } from "../RoomEdits";
import { addDoorway, sharedWalls } from "../SharedWalls";
import { CASINO, problemsIn } from "./casino";

const TABLE: MapPart = { kind: "station", id: "blackjack-1" };
const PARTS: MapPart[] = [
    TABLE,
    { kind: "station", id: "slots-video-4" },
    { kind: "room", id: "hall" },
    { kind: "corner", id: "hall", index: 1 },
    { kind: "side", id: "hall", index: 1 },
    { kind: "doorway", index: 0 },
];

const type = (part: MapPart, label: string, value: number | string) => {
    const setting = settingsOf(CASINO, part).find((candidate) => candidate.label === label)!;
    return (setting.set as (typed: number | string) => typeof CASINO)(value);
};
const act = (part: MapPart, label: string, map = CASINO) =>
    actionsOf(map, part)
        .find((action) => action.label === label)!
        .run();

describe("parts of the map", () => {
    it("have names that tell them apart", () => {
        expect(PARTS.map((part) => nameOf(CASINO, part))).toEqual([
            "Blackjack (blackjack-1)",
            "Starlight (slots-video-4)",
            "Hall",
            "Corner 2 of Hall",
            "Side 2 of Hall",
            "Doorway from Hall to Lounge",
        ]);
    });

    it("are the same only if they are the same kind, id and number", () => {
        PARTS.forEach((a, row) => PARTS.forEach((b, column) => expect(isSamePart(a, { ...b })).toBe(row === column)));
        expect([isSamePart(null, null), isSamePart(TABLE, null)]).toEqual([true, false]);
    });

    it("are known to be there or gone", () => {
        PARTS.forEach((part) => expect(hasPart(CASINO, part)).toBe(true));
        expect(hasPart(CASINO, { kind: "corner", id: "hall", index: 4 })).toBe(false);
        expect(hasPart(CASINO, { kind: "side", id: "gone", index: 0 })).toBe(false);
        expect(hasPart(CASINO, { kind: "doorway", index: 1 })).toBe(false);
        expect(countBeside(CASINO, { kind: "corner", id: "hall", index: 0 })).toBe(4);
    });
});

describe("typing in exact sizes", () => {
    it("offers settings for every part, which change nothing if typed in as they are", () => {
        for (const part of PARTS) {
            const settings = settingsOf(CASINO, part);
            expect(settings.length).toBeGreaterThan(0);
            for (const { label, value } of settings) {
                expect(type(part, label, value)).toEqual(CASINO);
            }
        }
    });

    it("moves, turns, widens, bends and renames", () => {
        expect(stationIn(type(TABLE, "East", 6.5), TABLE)?.x).toBe(6.5);
        expect(stationIn(type(TABLE, "Facing", -30.04), TABLE)?.heading).toBe(330);
        expect(type(PARTS[5], "Width", 3).doorways[0].width).toBe(3);
        expect(cornersIn(type(PARTS[4], "Bend", 1.5), "hall")[1].bend).toBe(1.5);
        expect(type(PARTS[2], "Name", "Grand Hall").rooms[0].name).toBe("Grand Hall");
        expect(type(PARTS[2], "Around It", "hedge").rooms[0].enclosure).toBe("hedge");
        expect(type(PARTS[2], "Around It", "moat")).toBe(CASINO);
    });

    it("raises ceilings and doorways, and keeps only what is not usual", () => {
        const raised = type(PARTS[2], "Height", 6);
        expect(raised.rooms[0].height).toBe(6);
        expect(type(PARTS[2], "Height", 0)).toBe(CASINO);
        expect(type(PARTS[5], "Height", 3.2).doorways[0]).toEqual({ x: 10, z: 3, width: 2.5, height: 3.2 });
        expect(type(PARTS[5], "Height", -1)).toBe(CASINO);
        const hedged = settingsOf(raised, PARTS[2]).find(({ label }) => label === "Around It")!;
        expect(hedged.type === "choice" && hedged.set("hedge").rooms[0].height).toBeUndefined();
        expect(problemsIn(raised)).toEqual([]);
    });

    it("turns a cabinet only to stand square", () => {
        expect(turnStation(CASINO, "slots-video-4", 100).stations[1].heading).toBe(90);
    });
});

describe("doing things to a part", () => {
    it("turns and copies a table, with an id that nothing else had", () => {
        expect(stationIn(act(TABLE, "Turn")!.map, TABLE)?.heading).toBe(90);
        const copied = act(PARTS[1], "Copy")!;
        expect(copied.selection).toEqual({ kind: "station", id: "slots-video-5" });
        expect(stationIn(copied.map, copied.selection)).toMatchObject({ x: 15.9, z: 11, kind: "slots-video" });
        expect(problemsIn(copied.map)).toEqual([]);
    });

    it("chooses nothing after a part is gone, and keeps it chosen otherwise", () => {
        for (const part of PARTS) {
            expect(act(part, "Delete")).toMatchObject({ selection: null });
        }
        expect(act(PARTS[4], "Split")?.selection).toEqual(PARTS[4]);
    });

    it("says when there is nothing to do", () => {
        expect(act(PARTS[4], "Straighten")).toBeNull();
        expect(act({ kind: "station", id: "gone" }, "Delete")?.map.stations).toEqual(CASINO.stations);
    });
});

describe("shared walls", () => {
    it("are where a doorway can go", () => {
        const [wall, ...others] = sharedWalls(CASINO);
        expect(others).toEqual([]);
        expect(wall.rooms.map(({ id }) => id)).toEqual(["hall", "lounge"]);
        expect(wall.path).toMatchObject({ from: { x: 10, z: 0 }, to: { x: 10, z: 12 } });
        expect(addDoorway(CASINO, { x: 10.5, z: 11.9 }, 1)?.doorways[1]).toEqual({ x: 10, z: 10.75, width: 2.5 });
        expect(addDoorway(CASINO, { x: 0, z: 6 }, 1)).toBeNull();
    });

    it("lead to a table in a new round room", () => {
        const { map } = addRoom(CASINO, circleRound({ x: 24, z: 6 }, 5))!;
        const joined = addDoorway(map, { x: 20.4, z: 6 }, 1)!;
        const full = addStation(joined, "blackjack", { x: 25, z: 7 });
        expect(full.selection).toEqual({ kind: "station", id: "blackjack-2" });
        // This includes that a player can walk there from the entrance.
        expect(problemsIn(full.map)).toEqual([]);
    });
});
