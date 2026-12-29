import { CasinoMap, MapStation, readCasinoMap } from "../CasinoMap";
import { layOutFloor } from "../FloorLayout";
import { checkSpace } from "../SpaceChecker";
import shapes from "./fixtures/map-shapes.json";

const box = (id: string, west: number, east: number, south: number, north: number) => ({
    id,
    name: id,
    outline: [
        { x: west, z: south },
        { x: east, z: south },
        { x: east, z: north },
        { x: west, z: north },
    ],
});

/** A hall 24 m long and 16 m deep with a room at its far end, each a wide archway away, and one table in the hall. */
const ROOMY = {
    version: 2,
    spawn: { x: 0, z: -7, heading: 0 },
    rooms: [box("hall", -12, 12, -8, 8), box("lounge", -12, 12, 8, 20)],
    doorways: [{ x: 0, z: 8, width: 4 }],
    stations: [{ id: "blackjack-1", kind: "blackjack", x: -7, z: 0, heading: 0 }],
    dressing: { looks: { hall: shapes.dressing.looks.hall, lounge: shapes.dressing.looks.hall } },
};

function check(change: Partial<CasinoMap>): string[] {
    const map = { ...readCasinoMap(ROOMY), ...change };
    const { layout, problems } = layOutFloor(map);
    expect(problems).toEqual([]);
    return checkSpace(layout).map(({ part, problem }) => `${part} ${problem}`);
}

const table = (id: string, kind: MapStation["kind"], x: number, z: number, heading = 0): MapStation => ({
    id,
    kind,
    x,
    z,
    heading,
});

describe("checking the space on a floor", () => {
    it("is content with a roomy hall", () => {
        expect(check({})).toEqual([]);
        expect(check({ stations: [table("pool-1", "pool", 6, 0), table("blackjack-1", "blackjack", -7, 0)] })).toEqual(
            [],
        );
    });

    it("notices tables that leave no wide way through", () => {
        const row = [-8.8, -4.4, 0, 4.4, 8.8].map((x, index) => table(`craps-${index}`, "craps", x, 2));
        expect(check({ stations: row })).toEqual(['room "hall" has no way 3 m wide from its entrance to this doorway']);
    });

    it("notices seats with their backs to a wall or to other seats", () => {
        const problem = "has less than 2 m behind its seats";
        expect(check({ stations: [table("blackjack-1", "blackjack", -7, -5.5)] })).toEqual([
            `station "blackjack-1" ${problem}`,
        ]);
        const backToBack = [table("a", "blackjack", -7, 1), table("b", "blackjack", -7, -2, 180)];
        expect(check({ stations: backToBack })).toEqual([`station "a" ${problem}`, `station "b" ${problem}`]);
        // Two who sit across from each other both need the space.
        expect(check({ stations: [table("go-1", "go", -7, 6)] })).toEqual([`station "go-1" ${problem}`]);
    });

    it("notices a pool table without space for a cue", () => {
        expect(check({ stations: [table("pool-1", "pool", 6, 5.8)] })).toEqual([
            'station "pool-1" has less than 1.6 m of open floor round it',
        ]);
    });

    it("notices whatever stands in the way of a throw", () => {
        const board = table("darts-1", "darts", -11.4, 0, 270);
        expect(check({ stations: [board] })).toEqual([]);
        // It is beside the board, but its stools reach into the way of the darts.
        expect(check({ stations: [board, table("go-1", "go", -9.5, 1.2)] })).toEqual(
            expect.arrayContaining(['station "darts-1" has less than 2.6 m of open floor in front of it']),
        );
    });

    it("lets a long lane lie either way, with its run-up at the front", () => {
        const lanes = (z: number): string[] => check({ stations: [table("bowling-1", "bowling", 0, z, 90)] });
        expect(lanes(-1.5)).toEqual(
            expect.arrayContaining(['station "bowling-1" has less than 4.5 m of open floor in front of it']),
        );
    });

    it("notices a cabinet that hides the middle of a hall", () => {
        expect(check({ stations: [table("slots-1", "slots-classic", 0, 4, 180)] })).toEqual(
            expect.arrayContaining(['room "hall" has something tall between this doorway and its middle']),
        );
        // Players see over a table, and whatever stands in the middle is the view.
        expect(check({ stations: [table("concierge-1", "concierge", 0, 0)] })).toEqual([]);
    });
});
