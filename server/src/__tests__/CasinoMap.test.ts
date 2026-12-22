import { CASINO_FLOOR } from "../../../DamnSimple-Blackjack/src/casino/floor/FloorLayout";

// Table limits and seats will come from the map, so it has to load here without a browser or a bundler.
it("reads the same casino map as the game", () => {
    expect(CASINO_FLOOR.stations.map(({ id }) => id)).toContain("blackjack-1");
});
