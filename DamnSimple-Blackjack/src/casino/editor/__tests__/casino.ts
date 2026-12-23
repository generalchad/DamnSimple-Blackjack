import { CasinoMap, readCasinoMap } from "../../floor/CasinoMap";
import { checkCasinoMap } from "../../floor/MapChecker";
import { outlineArea, outlineThrough } from "../../floor/FloorOutline";
import { cornersIn } from "../RoomEdits";
import { writeCasinoMap } from "../MapWriter";

const LOOK = {
    wall: "#5B2A2E",
    motif: "#8A4A3A",
    neon: "#E9B43C",
    carpetTint: "#FFFFFF",
    light: "#FFE7C2",
    brightness: 1,
};

/** A hall and a lounge that share a wall at x = 10, with a doorway in it and a table in each. */
export const CASINO: CasinoMap = readCasinoMap({
    version: 2,
    spawn: { x: 5, z: 1.5, heading: 0 },
    rooms: [
        { id: "hall", name: "Hall", outline: box(0, 0, 10, 12) },
        { id: "lounge", name: "Lounge", outline: box(10, 0, 20, 12) },
    ],
    doorways: [{ x: 10, z: 3, width: 2.5 }],
    stations: [
        { id: "blackjack-1", kind: "blackjack", x: 5, z: 8, heading: 0 },
        { id: "slots-video-4", kind: "slots-video", x: 15, z: 11, heading: 0 },
    ],
    dressing: { looks: { hall: LOOK, lounge: { ...LOOK, wall: "#17555A" } } },
});

function box(minX: number, minZ: number, maxX: number, maxZ: number) {
    return [
        { x: minX, z: minZ },
        { x: maxX, z: minZ },
        { x: maxX, z: maxZ },
        { x: minX, z: maxZ },
    ];
}

/** What is wrong with a map, once it has been through the file as a save would do. */
export function problemsIn(map: CasinoMap): string[] {
    const saved = readCasinoMap(JSON.parse(writeCasinoMap(map)));
    return checkCasinoMap(saved).map(({ part, problem }) => `${part} ${problem}`);
}

export const areaOf = (map: CasinoMap, id: string): number => outlineArea(outlineThrough(cornersIn(map, id)));
