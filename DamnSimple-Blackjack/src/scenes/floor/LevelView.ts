import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { CasinoLevel, elevatorDoor } from "../../casino/floor/CasinoBuilding";
import { mapFloor } from "../../casino/floor/FloorRoute";
import { FloorWalker } from "../../casino/floor/FloorWalker";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { makeDoors } from "./Elevator";
import { FloorKit } from "./FloorKit";
import { FloorModel } from "./FloorModel";
import { WalkControls } from "./WalkControls";

/** All the parts that change floors together. The camera, HUD and player session outlive them. */
export function drawLevel(camera: TargetCamera, eyeHeight: number, levels: readonly CasinoLevel[], level: CasinoLevel) {
    const kit = new FloorKit(camera.getScene());
    try {
        const { layout, name } = level;
        const door = elevatorDoor(layout);
        mapFloor(layout);
        const model = kit.own(new FloorModel(kit.scene));
        model.show(layout, { current: levels.indexOf(level), count: levels.length, name });
        const showDoors = makeDoors(kit, door);
        showDoors(1);
        const walker = new FloorWalker(layout, prefersReducedMotion);
        const controls = kit.own(new WalkControls(camera, eyeHeight, layout, walker));
        return {
            level,
            elevator: door.room,
            showDoors,
            walker,
            controls,
            standIns: model.standIns,
            dispose: () => kit.dispose(),
        };
    } catch (error) {
        kit.dispose();
        throw error;
    }
}
