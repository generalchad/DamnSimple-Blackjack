import casinoMap from "../../../DamnSimple-Blackjack/src/casino/floor/casino-map.json";
import { readCasinoMap } from "../../../DamnSimple-Blackjack/src/casino/floor/CasinoMap";
import { CASINO_FLOOR } from "../../../DamnSimple-Blackjack/src/casino/floor/FloorLayout";
import { checkCasinoMap } from "../../../DamnSimple-Blackjack/src/casino/floor/MapChecker";

// Table limits and seats will come from the map, so it has to load here without a browser or a bundler.
it("reads the same casino map as the game", () => {
    expect(CASINO_FLOOR.stations.map(({ id }) => id)).toContain("blackjack-1");
    expect(checkCasinoMap(readCasinoMap(casinoMap))).toEqual([]);
});
