import casinoMap from "../casino-map.json";
import { readCasinoMap } from "../CasinoMap";
import { clearanceFrom, FloorPoint, Obstacle } from "../FloorGeometry";
import { buildFloorLayout, PLAYER_RADIUS } from "../FloorLayout";
import { canStandAt } from "../FloorMovement";
import { STATION_KINDS } from "../StationKinds";
import floorV1 from "./fixtures/floor-v1.json";
import shapes from "./fixtures/map-shapes.json";
import mapV1 from "./fixtures/map-v1.json";

type Json = Record<string, unknown>;
type MapParts = Record<"doorways" | "stations" | "nooks", Json[]> & {
    rooms: (Json & { outline: Json[] })[];
    spawn: Json;
    dressing: { looks: Record<string, Json> };
} & Json;

/** A copy of a good map with something changed in it. */
function mapWith<T>(change: (map: T) => void, original: unknown = shapes): T {
    const map = JSON.parse(JSON.stringify(original)) as T;
    change(map);
    return map;
}

/** Whether a player had room to stand on the floor that the old code built, where rooms were rectangles. */
function couldStandAt({ rooms, walls, stations }: typeof floorV1, { x, z }: FloorPoint): boolean {
    const obstacles = [...walls, ...stations.map(({ footprint }) => footprint)] as Obstacle[];
    return (
        rooms.some(({ minX, maxX, minZ, maxZ, cornerCut = 0 }) => {
            const toCorner = Math.min(x - minX, maxX - x) + Math.min(z - minZ, maxZ - z);
            return x >= minX && x <= maxX && z >= minZ && z <= maxZ && toCorner >= cornerCut;
        }) && obstacles.every((obstacle) => clearanceFrom({ x, z }, obstacle).distance >= PLAYER_RADIUS)
    );
}

const NOWHERE = [
    { x: 6, z: 1 },
    { x: 14, z: 1 },
    { x: 14, z: 3 },
];
const SLANTED = { kind: "slots-classic", heading: 45 };

const open = (file: unknown) => buildFloorLayout(readCasinoMap(file));

/** The same map with a corner of the annex set apart, behind a divider on one side. */
const addNook = (map: MapParts, change: Json = {}): void => {
    const outline = [
        { x: 6, z: 1, divider: true },
        { x: 9, z: 1 },
        { x: 9, z: 3.5 },
        { x: 6, z: 3.5 },
    ];
    map.nooks = [{ id: "tea-corner", name: "Tea Corner", height: 3, outline, ...change }];
    map.dressing.looks["tea-corner"] = map.dressing.looks.annex;
    map.stations.splice(2, 1);
};

describe("reading a casino map", () => {
    it("reads the map that the game ships", () => {
        expect(() => open(casinoMap)).not.toThrow();
    });

    // Neither fixture may change when the casino does. The floor was saved from the code that came before map files.
    it("builds the same floor as ever from a version 1 map", () => {
        const layout = open(mapV1);
        const { rooms, doorways, stations, spawn } = JSON.parse(JSON.stringify(layout)) as typeof floorV1;
        expect({ stations, spawn }).toEqual({ stations: floorV1.stations, spawn: floorV1.spawn });
        // Every room looked like this before it could choose.
        const usual = {
            style: "googie",
            emblem: "stars",
            wallpaper: "starbursts",
            ceiling: "#0E1B22",
            ceilingMotif: "#1D3640",
        };
        expect(rooms.map(({ id, name, look }) => ({ id, name, look }))).toEqual(
            floorV1.rooms.map(({ id, name, look }) => ({ id, name, look: { ...usual, ...look } })),
        );
        expect(doorways.map(({ centre, width }) => ({ centre, width }))).toEqual(
            floorV1.doorways.map(({ centre, width }) => ({ centre, width })),
        );
        const changed: FloorPoint[] = [];
        // Off the round figures that walls stand on, where rounding could go either way.
        for (let x = -20.93; x < 21; x += 0.17) {
            for (let z = -10.93; z < 17; z += 0.17) {
                if (canStandAt(layout, { x, z }) !== couldStandAt(floorV1, { x, z })) changed.push({ x, z });
            }
        }
        expect(changed).toEqual([]);
    });

    it("lays out a nook in its room, with a divider that stops players", () => {
        expect(open(shapes).nooks).toEqual([]);
        const layout = open(mapWith<MapParts>((map) => addNook(map)));
        expect(layout.nooks).toEqual([
            expect.objectContaining({ id: "tea-corner", roomId: "annex", ceiling: 3, dividers: [expect.anything()] }),
        ]);
        expect(canStandAt(layout, { x: 7.5, z: 1.2 })).toBe(false);
        // The other sides are open.
        expect(canStandAt(layout, { x: 6, z: 2 })).toBe(true);
    });

    it("refuses a broken version 1 map as clearly as a new one", () => {
        type OldMap = { rooms: Json[]; doorways: Json[] };
        const refuse = (change: (map: OldMap) => void) => () => open(mapWith(change, mapV1));
        expect(refuse((map) => delete map.rooms[3].maxX)).toThrow('room "card-pit" needs a number for maxX');
        expect(refuse((map) => (map.rooms[3].maxX = -20))).toThrow('room "card-pit" needs minX below maxX');
        expect(refuse((map) => (map.rooms[1].cornerCut = -1))).toThrow('room "rotunda" needs a cornerCut above 0');
        expect(refuse((map) => (map.doorways[0].along = "y"))).toThrow('doorway number 1 needs one of "x", "z"');
    });

    it("converts an older map one version at a time, and leaves a newer one alone", () => {
        const map = { ...shapes, version: 1 };
        const upgrades = [
            (file: object) => ({ ...file, version: 2, spawn: { x: 1, z: -3, heading: 0 } }),
            (file: object) => ({ ...file, version: 3, doorways: [] }),
        ];
        const fromFirst = readCasinoMap(map, upgrades);
        expect([fromFirst.spawn.x, fromFirst.doorways]).toEqual([1, []]);
        const fromSecond = readCasinoMap({ ...map, version: 2 }, upgrades);
        expect([fromSecond.spawn.x, fromSecond.doorways]).toEqual([0, []]);
        const fromLatest = readCasinoMap({ ...map, version: 3 }, upgrades);
        expect(fromLatest.doorways).toHaveLength(shapes.doorways.length);
    });

    it.each<[string, (map: MapParts) => void, string]>([
        ["a missing version", (map) => delete map.version, "the file does not say which version it is"],
        ["a map from a newer game", (map) => (map.version = 99), "is version 99, but this game only reads up to"],
        ["a list that is not one", (map) => (map.stations = 5 as never), "the file needs a list for stations"],
        [
            "a room without an outline",
            (map) => (map.rooms[2].outline = 5 as never),
            'room "annex" needs a list for outline',
        ],
        ["a corner nowhere", (map) => delete map.rooms[2].outline[1].z, "corner number 2 needs a number for z"],
        ["two corners in one place", (map) => (map.rooms[2].outline[1].x = 3), 'room "annex" has two corners in one'],
        ["a side bent too far", (map) => (map.rooms[0].outline[0].bend = 6), "by more than half its length, 5"],
        ["a room that is only a line", (map) => map.rooms[1].outline.splice(2), 'room "garden" has no floor inside'],
        ["a room with moats", (map) => (map.rooms[1].enclosure = "moat"), 'one of "walls", "hedge", "fence"'],
        ["a room without an id", (map) => delete map.rooms[1].id, "room number 2 needs some text for id"],
        ["two rooms with one id", (map) => (map.rooms[1].id = "hall"), 'room "hall" is in the list twice'],
        ["a misspelt setting", (map) => (map.rooms[1].enclosur = "hedge"), 'room "garden" has something unknown'],
        [
            "a doorway away from any wall",
            (map) => (map.doorways[0].x = -4),
            "doorway number 1 is not on a wall that two",
        ],
        ["a doorway to nowhere", (map) => (map.doorways[0].x = -12), "doorway number 1 is not on a wall that two"],
        ["a doorway wider than its wall", (map) => (map.doorways[2].width = 9), "doorway number 3 is not on a wall"],
        [
            "a doorway where walls part",
            (map) => map.rooms[1].outline.splice(1, 2, { x: -5, z: -4 }, { x: -5, z: 4 }),
            "do not follow the same line",
        ],
        ["a doorway that is not one", (map) => (map.doorways[1] = 5 as never), "doorway number 2 is missing"],
        ["a game nobody made", (map) => (map.stations[0].kind = "snap"), 'station "blackjack-1" is of an unknown kind'],
        ["a kind that JavaScript knows", (map) => (map.stations[0].kind = "toString"), 'unknown kind, "toString"'],
        ["a table outside", (map) => (map.stations[0].z = 40), 'station "blackjack-1" does not stand in any room'],
        ["a slanting cabinet", (map) => Object.assign(map.stations[0], SLANTED), 'station "blackjack-1" can only face'],
        ["a room with no look", (map) => delete map.dressing.looks.hall, '"hall" in "looks"'],
        ["a look for no room", (map) => (map.dressing.looks.attic = {}), 'something unknown in it, "attic"'],
        ["a nook across a wall", (map) => addNook(map, { outline: NOWHERE }), 'nook "tea-corner" does not lie inside'],
        ["a nook with a room's id", (map) => addNook(map, { id: "annex" }), 'room "annex" is in the list twice'],
        ["a nook with no look", (map) => (addNook(map), delete map.dressing.looks["tea-corner"]), '"tea-corner"'],
        [
            "a divider that is no yes or no",
            (map) => (addNook(map), ((map.nooks[0].outline as Json[])[0].divider = "low")),
            "needs true or false for divider",
        ],
        ["a wallpaper nobody made", (map) => (map.dressing.looks.hall.wallpaper = "tartan"), 'one of "starbursts"'],
        ["a broken ceiling", (map) => (map.dressing.looks.hall.ceiling = "teal"), '"#3FE0D0" for ceiling'],
        ["a broken colour", (map) => (map.dressing.looks.hall.wall = "teal"), '"hall" in "looks"'],
    ])("refuses %s, and says where it is", (_what, change, message) => {
        expect(() => open(mapWith(change))).toThrow(message);
    });

    it.each([null, "", [], 5])("refuses %j, which is no map at all", (file) => {
        expect(() => open(file)).toThrow("The casino map is broken: the file does not hold a map.");
    });

    it("lets a cabinet face any wall", () => {
        for (const heading of [0, 90, 180, 270, -90]) {
            expect(() =>
                open(mapWith<MapParts>((map) => Object.assign(map.stations[0], { ...SLANTED, heading }))),
            ).not.toThrow();
        }
    });
});

it("writes every colour in the station catalogue so that the floor can draw it", () => {
    const colors = Object.values(STATION_KINDS).flatMap(({ model }) =>
        Object.entries(model).flatMap(([part, value]) => (part === "type" || part === "board" ? [] : [value])),
    );
    expect(colors.length).toBeGreaterThan(0);
    colors.forEach((color) => expect(color).toMatch(/^#[0-9A-F]{6}$/));
});
