import casinoMap from "../casino-map.json";
import { readCasinoMap } from "../CasinoMap";
import { buildFloorLayout } from "../FloorLayout";
import { STATION_KINDS } from "../StationKinds";
import floorV1 from "./fixtures/floor-v1.json";
import mapV1 from "./fixtures/map-v1.json";

type Json = Record<string, unknown>;
type MapParts = Record<"rooms" | "doorways" | "stations", Json[]> & {
    spawn: Json;
    dressing: { looks: Record<string, Json> };
} & Json;

/** A copy of a good map with something changed in it. */
function mapWith(change: (map: MapParts) => void): unknown {
    const map = JSON.parse(JSON.stringify(mapV1)) as MapParts;
    change(map);
    return map;
}

const open = (file: unknown) => buildFloorLayout(readCasinoMap(file));

describe("reading a casino map", () => {
    it("reads the map that the game ships", () => {
        expect(() => open(casinoMap)).not.toThrow();
    });

    // Neither fixture may change when the casino does. The floor was saved from the code that came before map files.
    it("builds the same floor as ever from a version 1 map", () => {
        const { obstacles, ...floor } = JSON.parse(JSON.stringify(open(mapV1))) as typeof floorV1 & Json;
        expect(floor).toEqual(floorV1);
        expect(obstacles).toEqual([...floorV1.walls, ...floorV1.stations.map(({ footprint }) => footprint)]);
    });

    it("converts an older map one version at a time, and leaves a newer one alone", () => {
        const upgrades = [
            (file: object) => ({ ...file, version: 2, spawn: { x: 1, z: -9, heading: 0 } }),
            (file: object) => ({ ...file, version: 3, doorways: [] }),
        ];
        const fromFirst = readCasinoMap(mapV1, upgrades);
        expect([fromFirst.spawn.x, fromFirst.doorways]).toEqual([1, []]);
        const fromSecond = readCasinoMap({ ...mapV1, version: 2 }, upgrades);
        expect([fromSecond.spawn.x, fromSecond.doorways]).toEqual([0, []]);
        const fromLatest = readCasinoMap({ ...mapV1, version: 3 }, upgrades);
        expect(fromLatest.doorways).toHaveLength(mapV1.doorways.length);
    });

    it.each<[string, (map: MapParts) => void, string]>([
        ["a missing version", (map) => delete map.version, "the file does not say which version it is"],
        ["a map from a newer game", (map) => (map.version = 99), "is version 99, but this game only reads up to"],
        ["a list that is not one", (map) => (map.stations = 5 as never), "the file needs a list of stations"],
        ["a room without a size", (map) => delete map.rooms[3].maxX, 'room "card-pit" needs a number for maxX'],
        ["a room inside out", (map) => (map.rooms[3].maxX = -20), 'room "card-pit" needs minX below maxX'],
        ["a room without an id", (map) => delete map.rooms[1].id, "room number 2 needs some text for id"],
        ["two rooms with one id", (map) => (map.rooms[1].id = "entrance"), 'room "entrance" is in the list twice'],
        ["a misspelt setting", (map) => (map.rooms[1].cornerCutt = 1), 'room "rotunda" has something unknown in it'],
        ["a negative corner", (map) => (map.rooms[1].cornerCut = -1), 'room "rotunda" needs a cornerCut above 0'],
        ["a doorway that slants", (map) => (map.doorways[0].along = "y"), "doorway number 1 needs"],
        ["a doorway that is not one", (map) => (map.doorways[1] = 5 as never), "doorway number 2 is missing"],
        ["a game nobody made", (map) => (map.stations[1].kind = "snap"), 'station "blackjack-1" is of an unknown kind'],
        ["a kind that JavaScript knows", (map) => (map.stations[1].kind = "toString"), 'unknown kind, "toString"'],
        ["a table outside", (map) => (map.stations[1].z = 40), 'station "blackjack-1" does not stand in any room'],
        ["a slanting cabinet", (map) => (map.stations[4].heading = 45), 'station "slots-classic-1" can only face'],
        ["a room with no look", (map) => delete map.dressing.looks.rotunda, '"rotunda" in "looks"'],
        ["a look for no room", (map) => (map.dressing.looks.attic = {}), 'something unknown in it, "attic"'],
        ["a broken colour", (map) => (map.dressing.looks.rotunda.wall = "teal"), '"rotunda" in "looks"'],
    ])("refuses %s, and says where it is", (_what, change, message) => {
        expect(() => open(mapWith(change))).toThrow(message);
    });

    it.each([null, "", [], 5])("refuses %j, which is no map at all", (file) => {
        expect(() => open(file)).toThrow("The casino map is broken: the file does not hold a map.");
    });

    it("lets a cabinet face any wall", () => {
        for (const heading of [0, 90, 180, 270, -90]) {
            expect(() => open(mapWith((map) => (map.stations[4].heading = heading)))).not.toThrow();
        }
    });
});

it("writes every colour in the station catalogue so that the floor can draw it", () => {
    const colors = Object.values(STATION_KINDS).flatMap(({ model: { type: _type, ...rest } }) => Object.values(rest));
    expect(colors.length).toBeGreaterThan(0);
    colors.forEach((color) => expect(color).toMatch(/^#[0-9A-F]{6}$/));
});
