import { readCasinoMap } from "./CasinoMap";
import mapFile from "./casino-map.json";
import { buildFloorLayout, FloorLayout } from "./FloorLayout";

/**
 * The casino floor. To change it, edit `casino-map.json`; the tests check that players can reach every station.
 * It has a file of its own so that nothing else loads the map: the editor reads it fresh from the dev server.
 */
export const CASINO_FLOOR: FloorLayout = buildFloorLayout(readCasinoMap(mapFile));
