import { casinoBuilding, CASINO_LEVELS, elevatorDoor } from "../CasinoBuilding";
import { readCasinoMap } from "../CasinoMap";
import { findGame } from "../FloorDirectory";
import { buildFloorLayout } from "../FloorLayout";
import { outlineContains } from "../FloorOutline";
import { checkCasinoMap } from "../MapChecker";
import casualFloor from "../casual-floor.json";
import landing from "../landing.json";

it("starts each floor inside the elevator with a clear path out", () => {
    expect(CASINO_LEVELS).toHaveLength(6);
    expect(new Set(CASINO_LEVELS.map((level) => level.layout)).size).toBe(CASINO_LEVELS.length);
    expect(checkCasinoMap(readCasinoMap(landing))).toEqual([]);
    expect(checkCasinoMap(readCasinoMap(casualFloor))).toEqual([]);
    for (const { layout } of CASINO_LEVELS) {
        expect(outlineContains(elevatorDoor(layout).room.outline, layout.spawn.position)).toBe(true);
    }
    expect(() => casinoBuilding(CASINO_LEVELS)).not.toThrow();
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
