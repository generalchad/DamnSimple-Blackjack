import { casinoBuilding, CASINO_LEVELS, elevatorDoor } from "../CasinoBuilding";
import { readCasinoMap } from "../CasinoMap";
import { findGame } from "../FloorDirectory";
import { buildFloorLayout } from "../FloorLayout";
import { outlineContains } from "../FloorOutline";
import { checkCasinoMap } from "../MapChecker";
import alley from "../alley.json";
import landing from "../landing.json";
import { checkSpace } from "../SpaceChecker";

it("starts each floor inside the elevator with a clear path out", () => {
    expect(CASINO_LEVELS.map(({ name }) => name)).toEqual(["Main Casino", "The Alley"]);
    for (const { layout } of CASINO_LEVELS) {
        expect(outlineContains(elevatorDoor(layout).room.outline, layout.spawn.position)).toBe(true);
    }
    expect(() => casinoBuilding(CASINO_LEVELS)).not.toThrow();
});

it("gives everything in The Alley its place, and space round it", () => {
    const map = readCasinoMap(alley);
    expect(checkCasinoMap(map)).toEqual([]);
    expect(checkSpace(buildFloorLayout(map))).toEqual([]);
});

it("still has every table that a saved seat, a match or a link may lead to", () => {
    const ids = casinoBuilding(CASINO_LEVELS).stations.map(({ id }) => id);
    const opened = ["pool-1", "pool-2", "pool-3", "darts-1", "darts-2", "crokinole-1", "crokinole-2"];
    const planned = ["go-1", "go-2", "carrom-1", "carrom-2"];
    expect(ids).toEqual(expect.arrayContaining([...opened, ...planned]));
});

it("finds a station on a different floor by id, and keeps the first match for a game link", () => {
    const main = CASINO_LEVELS[0];
    const upper = {
        name: "Upstairs",
        layout: buildFloorLayout(
            readCasinoMap({
                ...landing,
                stations: [{ id: "upstairs-table", kind: "blackjack", x: 0, z: 0, heading: 0 }],
            }),
        ),
    };
    const building = casinoBuilding([main, upper]);
    const table = upper.layout.stations[0];
    expect(building.levelOf(table)).toBe(upper);
    expect(findGame(building, table.id)).toBe(table);
    expect(findGame(building, "blackjack")).toBe(findGame(main.layout, "blackjack"));
    expect(building.directory.at(-1)?.entries[0].station).toBe(table);
    expect(() => casinoBuilding([main, upper, upper])).toThrow(table.id);
});
