import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MAP_VERSION, readCasinoMap } from "../../floor/CasinoMap";
import mapV1 from "../../floor/__tests__/fixtures/map-v1.json";
import { writeCasinoMap } from "../MapWriter";

const FLOOR_FOLDER = join(__dirname, "../../floor");
const textOf = (file: string): string => readFileSync(join(FLOOR_FOLDER, file), "utf8");

describe("writing a map file", () => {
    it("changes nothing in the casino's own file, so Git shows only real edits", () => {
        const text = textOf("casino-map.json");
        expect(writeCasinoMap(readCasinoMap(JSON.parse(text)))).toBe(text);
    });

    it.each(["casino-map.json", "__tests__/fixtures/map-shapes.json"])("keeps everything in %s", (file) => {
        const map = readCasinoMap(JSON.parse(textOf(file)));
        expect(readCasinoMap(JSON.parse(writeCasinoMap(map)))).toEqual(map);
    });

    it("writes an older map as the version the game expects", () => {
        const map = readCasinoMap(mapV1);
        const file = JSON.parse(writeCasinoMap(map));
        expect(file.version).toBe(MAP_VERSION);
        expect(readCasinoMap(file)).toEqual(map);
    });

    it("writes nooks with their dividers", () => {
        const map = readCasinoMap(JSON.parse(textOf("casino-map.json")));
        const [{ outline, id: roomId }] = map.rooms;
        const [first, ...others] = outline;
        const nook = { id: "bar", name: "Bar", height: 3, outline: [{ ...first, divider: true }, ...others] };
        const looks = { ...map.dressing.looks, bar: map.dressing.looks[roomId] };
        const withNook = { ...map, nooks: [nook], dressing: { looks } };
        const text = writeCasinoMap(withNook);
        expect(text).toContain('"divider": true');
        expect(readCasinoMap(JSON.parse(text))).toEqual(withNook);
    });

    it("leaves no trail of digits behind a sum", () => {
        const map = readCasinoMap(JSON.parse(textOf("casino-map.json")));
        const text = writeCasinoMap({ ...map, spawn: { x: 0.1 + 0.2, z: -1e-9, heading: 0 } });
        expect(text).toContain('"spawn": { "x": 0.3, "z": 0, "heading": 0 }');
    });

    it("writes a map with nothing in it", () => {
        const empty = { spawn: { x: 0, z: 0, heading: 0 }, rooms: [], nooks: [], doorways: [], stations: [] };
        const text = writeCasinoMap({ ...empty, dressing: { looks: {} } });
        expect(readCasinoMap(JSON.parse(text))).toEqual({ ...empty, dressing: { looks: {} } });
    });
});
