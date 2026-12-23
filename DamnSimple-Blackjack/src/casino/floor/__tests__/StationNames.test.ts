import { CASINO_FLOOR } from "../CasinoFloor";
import { stationName } from "../StationNames";

it("names every station on the floor", () => {
    CASINO_FLOOR.stations.forEach((station) => expect(stationName(station)).toMatch(/\S/));
});
