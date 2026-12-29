import casinoMap from "../casino-map.json";
import { readCasinoMap } from "../CasinoMap";
import { checkCasinoMap } from "../MapChecker";
import { MOST_DRAWN } from "../FloorView";
import shapes from "./fixtures/map-shapes.json";

interface Spot {
    x: number;
    z: number;
}
type Corner = Spot & { bend?: number };
interface MapFile {
    spawn: Spot & { heading: number };
    rooms: { id: string; name: string; height?: number; outline: Corner[] }[];
    doorways: (Spot & { width: number; height?: number })[];
    stations: (Spot & { id: string; kind: string; heading: number })[];
    nooks?: { id: string; name: string; height?: number; outline: (Corner & { divider?: boolean })[] }[];
    dressing: { looks: Record<string, object> };
}

const CELLAR = [
    { x: -20, z: -2 },
    { x: -14, z: -2 },
    { x: -14, z: 2 },
    { x: -20, z: 2 },
];

function addRoom({ rooms, dressing }: MapFile, id: string, outline: Corner[]): void {
    rooms.push({ id, name: id, outline });
    dressing.looks[id] = shapes.dressing.looks.hall;
}

function addBox(map: MapFile, id: string, west: number, east: number, halfDepth: number): void {
    addRoom(map, id, [
        { x: west, z: -halfDepth },
        { x: east, z: -halfDepth },
        { x: east, z: halfDepth },
        { x: west, z: halfDepth },
    ]);
}

function addNook(map: MapFile, id: string, height: number, divider = false): void {
    const outline = [
        { x: -3, z: 0.6, divider },
        { x: 3, z: 0.6 },
        { x: 3, z: 3 },
        { x: -3, z: 3 },
    ];
    (map.nooks ??= []).push({ id, name: id, height, outline });
    map.dressing.looks[id] = shapes.dressing.looks.hall;
}

/** Checks a good map with something changed in it. */
function check(change: (map: MapFile) => void) {
    const map = JSON.parse(JSON.stringify(shapes)) as MapFile;
    change(map);
    return checkCasinoMap(readCasinoMap(map));
}

const move = (map: MapFile, station: number, x: number, z: number, heading: number) =>
    Object.assign(map.stations[station], { x, z, heading });

describe("checking a casino map", () => {
    it.each([
        ["the casino", casinoMap],
        ["a casino with rooms of every shape", shapes],
    ])("finds nothing wrong with %s", (_name, map) => {
        expect(checkCasinoMap(readCasinoMap(map))).toEqual([]);
    });

    // Where a fault cuts off a room, the checker names both.
    it.each<[string, (map: MapFile) => void, string[]]>([
        [
            "a doorway that leads nowhere",
            (map) => map.doorways.push({ x: -12, z: 0, width: 2 }),
            ["doorway number 4 is not on a wall that two rooms share, with space for its width"],
        ],
        [
            "a doorway that is too narrow",
            (map) => (map.doorways[2].width = 0.8),
            [
                "doorway number 3 is 0.8 m wide, and a player needs 1.2 m",
                'room "terrace" cannot be walked to from the entrance',
            ],
        ],
        [
            "a doorway that is too low",
            (map) => (map.doorways[2].height = 1.5),
            ["doorway number 3 is 1.5 m high, and a player needs 2 m"],
        ],
        [
            "an archway that leaves its sign no space under a ceiling",
            (map) => (map.doorways[0].height = 3.5),
            ['doorway number 1 needs a ceiling of 4.3 m for its sign, and room "hall" has 3.8 m'],
        ],
        [
            "two doorways in one place",
            (map) => map.doorways.push({ x: -4.9, z: 0.995, width: 2 }),
            ["doorway number 4 runs into doorway number 1"],
        ],
        [
            "a table in a doorway",
            (map) => move(map, 0, -3.9, 0, 270),
            [
                "doorway number 1 has something in the way",
                'room "garden" cannot be walked to from the entrance',
                'room "hall" has a part that nobody can walk to',
            ],
        ],
        ["a blocked entrance", (map) => (map.spawn.z = 1), ["the entrance has no space for a player to stand"]],
        [
            "rooms that overlap",
            (map) => addBox(map, "vault", -16, -11, 2),
            ['room "garden" overlaps room "vault"', 'room "vault" cannot be walked to from the entrance'],
        ],
        [
            "two rooms in the same place",
            (map) => {
                addBox(map, "vault", -18, -13, 2);
                addBox(map, "cellar", -18, -13, 2);
            },
            [
                'room "vault" overlaps room "cellar"',
                'room "vault" cannot be walked to from the entrance',
                'room "cellar" cannot be walked to from the entrance',
            ],
        ],
        [
            "a room with crossed sides",
            (map) =>
                addRoom(map, "vault", [
                    { x: -20, z: -3 },
                    { x: -14, z: 3 },
                    { x: -14, z: -3 },
                    { x: -20, z: 0 },
                ]),
            ['room "vault" has sides that cross each other', 'room "vault" cannot be walked to from the entrance'],
        ],
        [
            "a room too small to stand in",
            (map) => addBox(map, "vault", -14, -13.5, 0.4),
            ['room "vault" has no space for a player to stand'],
        ],
        [
            "tables that overlap",
            (map) => move(map, 1, 1.5, 1, 0),
            ['station "baccarat-1" overlaps station "blackjack-1"'],
        ],
        ["a table in a wall", (map) => move(map, 0, 0, 4.2, 0), ['station "blackjack-1" stands partly in a wall']],
        ["a table outside", (map) => move(map, 0, 0, 40, 0), ['station "blackjack-1" does not stand in any room']],
        [
            "a table with its players' side to the wall",
            (map) => move(map, 0, 0, 3.9, 180),
            ['station "blackjack-1" has no space in front of it for a player to stand'],
        ],
        [
            "a cabinet that is played from the next room",
            (map) => map.stations.push({ id: "slots-1", kind: "slots-classic", x: -3.95, z: -0.6, heading: 90 }),
            ['station "slots-1" is not the one offered to a player who stands in front of it'],
        ],
        [
            "a repeated id",
            (map) => (map.stations[1].id = "blackjack-1"),
            ['station "blackjack-1" has the same id as another station'],
        ],
        [
            "a table that nobody can reach behind another",
            (map) => {
                addBox(map, "vault", -20, -12, 1.6);
                map.doorways.push({ x: -12, z: 0, width: 2 });
                map.stations.push({ id: "front", kind: "blackjack", x: -15, z: 0, heading: 270 });
                map.stations.push({ id: "back", kind: "blackjack", x: -18, z: 0, heading: 270 });
            },
            ['station "back" cannot be walked to from the entrance', 'room "vault" has a part that nobody can walk to'],
        ],
    ])("notices %s", (_name, change, expected) => {
        expect(check(change).map(({ part, problem }) => `${part} ${problem}`)).toEqual(expected);
    });

    it("finds nothing wrong with a nook round a table", () => {
        expect(check((map) => addNook(map, "bar", 3))).toEqual([]);
    });

    it.each<[string, (map: MapFile) => void, string[]]>([
        [
            "nooks that overlap",
            (map) => (addNook(map, "bar", 3), addNook(map, "snug", 3)),
            ['nook "bar" overlaps nook "snug"'],
        ],
        [
            "a nook with a ceiling above that of its room",
            (map) => addNook(map, "bar", 5),
            ['nook "bar" has its ceiling at 5 m, and it needs one from 2.6 m to 3.7 m'],
        ],
        [
            "a nook with a ceiling too low to walk under",
            (map) => addNook(map, "bar", 2),
            ['nook "bar" has its ceiling at 2 m, and it needs one from 2.6 m to 3.7 m'],
        ],
        [
            "a table in a divider",
            (map) => addNook(map, "bar", 3, true),
            ['station "blackjack-1" stands partly in a divider'],
        ],
    ])("notices %s", (_name, change, expected) => {
        expect(check(change).map(({ part, problem }) => `${part} ${problem}`)).toEqual(expected);
    });

    it("notices a repeated room, which only the editor can make", () => {
        const map = readCasinoMap(shapes);
        const problems = checkCasinoMap({ ...map, rooms: [...map.rooms, { ...map.rooms[1], outline: CELLAR }] });
        expect(problems[0]).toMatchObject({ part: 'room "garden"', problem: "has the same id as another room" });
    });

    it("says where to look", () => {
        expect(check((map) => (map.doorways[2].width = 0.8))[0].place).toEqual({ x: 11, z: -2 });
        const [{ place }] = check((map) => addBox(map, "vault", -16, -11, 2));
        expect(place.x).toBeGreaterThan(-12);
        expect(place.x).toBeLessThan(-11);
        expect(Math.abs(place.z)).toBeLessThan(2);
    });

    it("lets a map with too much to draw work, but says so", () => {
        const problems = check((map) => {
            for (let index = 0; index < 13; index++) {
                const east = -12 - index * 3;
                addBox(map, `hall-${index}`, east - 3, east, 2);
                map.doorways.push({ x: east, z: 0, width: 2 });
            }
        });
        expect(problems).toHaveLength(1);
        expect(problems[0].mustFix).toBe(false);
        expect(problems[0].problem).toContain(`more than ${MOST_DRAWN} may be slow`);
    });

    it("warns once about a room whose signs would look unlit, and says where one is", () => {
        const problems = check((map) => Object.assign(map.dressing.looks.hall, { neon: "#1E5BB8" }));
        expect(problems).toHaveLength(1);
        expect(problems[0]).toMatchObject({ part: 'room "hall"', mustFix: false });
        expect(problems[0].problem).toContain("signs look unlit");
        expect(shapes.doorways).toContainEqual(expect.objectContaining(problems[0].place));
    });

    it("puts what must be fixed before what is only worth a look", () => {
        const problems = check((map) => {
            addBox(map, "vault", -20, -12, 1.6);
            map.doorways.push({ x: -12, z: 0, width: 2 });
            map.stations.push({ id: "front", kind: "blackjack", x: -15, z: 0, heading: 270 });
            map.stations.push({ id: "front", kind: "slots-classic", x: 0, z: -40, heading: 0 });
        });
        expect(problems.map(({ mustFix }) => mustFix)).toEqual([true, true, false]);
    });
});
