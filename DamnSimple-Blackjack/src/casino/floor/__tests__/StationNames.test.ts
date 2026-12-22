import { CASINO_FLOOR, FloorStation } from "../FloorLayout";
import { stationName } from "../StationNames";

describe("stationName", () => {
    it("names every station on the floor", () => {
        CASINO_FLOOR.stations.forEach((station) => expect(stationName(station)).toMatch(/\S/));
    });

    it("refuses a station nobody has named", () => {
        const station: FloorStation = { ...CASINO_FLOOR.stations[0], gameId: "roulette" };
        expect(() => stationName(station)).toThrow("roulette");
    });
});
