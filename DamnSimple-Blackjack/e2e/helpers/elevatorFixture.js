import { EngineStore } from "@babylonjs/core/Engines/engineStore";
import { CASINO_LEVELS } from "../../src/casino/floor/CasinoBuilding";
import { buildFloorLayout } from "../../src/casino/floor/FloorLayout";
import { readCasinoMap } from "../../src/casino/floor/CasinoMap";
import landing from "../../src/casino/floor/landing.json";

Object.defineProperty(window, "engine", { get: () => EngineStore.LastCreatedEngine });
// A floor of its own to break, so that the real ones stay as they are.
CASINO_LEVELS.push({ name: "Test Floor" });
CASINO_LEVELS.slice(1).forEach((level, index) => {
    level.layout = buildFloorLayout(
        readCasinoMap({
            ...landing,
            stations: [{ id: "test-table-" + index, kind: "blackjack", x: 0, z: 0, heading: 0 }],
        }),
    );
});

// The first attempt at this stop has a broken map. The retry gets the real door.
const layout = CASINO_LEVELS[2].layout;
const doors = layout.doorways;
let broken = false;
Object.defineProperty(layout, "doorways", {
    get() {
        if (broken) {
            broken = false;
            return [];
        }
        return doors;
    },
});
window.addEventListener("breakDoor", () => {
    broken = true;
});
