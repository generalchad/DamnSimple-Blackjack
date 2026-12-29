import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { CasinoLevel, elevatorDoor } from "../../casino/floor/CasinoBuilding";
import { mapFloor } from "../../casino/floor/FloorRoute";
import { FloorWalker } from "../../casino/floor/FloorWalker";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { hasGames } from "../../games/GameFiles";
import { makeDisplay, makeDoors } from "./Elevator";
import { FloorKit } from "./FloorKit";
import { FloorModel } from "./FloorModel";
import { WalkControls } from "./WalkControls";

/** All the parts that change floors together. The camera, HUD and player session outlive them. */
export function drawLevel(camera: TargetCamera, eyeHeight: number, levels: readonly CasinoLevel[], level: CasinoLevel) {
    const kit = new FloorKit(camera.getScene());
    try {
        const { layout } = level;
        const door = elevatorDoor(layout);
        mapFloor(layout);
        const model = kit.own(new FloorModel(kit.scene));
        model.show(layout, true);
        const showDoors = makeDoors(kit, door);
        showDoors(1);
        const display = makeDisplay(
            kit,
            door,
            levels.map((stop) => ({ name: stop.name, isOpen: hasGames(stop.layout) })),
        );
        display.showFloor(levels.indexOf(level));
        const walker = new FloorWalker(layout, prefersReducedMotion);
        const controls = kit.own(new WalkControls(camera, eyeHeight, layout, walker));
        return {
            level,
            elevator: door.room,
            showDoors,
            display,
            walker,
            controls,
            standIns: model.standIns,
            /** Leaves out the rooms that nobody can see from where the picture is taken, on foot or at a table. */
            drawInSight: () => {
                const eyes = kit.scene.activeCamera ?? camera;
                // Working out the view is what brings its place up to date.
                eyes.getViewMatrix();
                const { x, z } = eyes.globalPosition;
                model.drawFor({ x: x / SCENE_UNITS_PER_METRE, z: z / SCENE_UNITS_PER_METRE });
            },
            dispose: () => kit.dispose(),
        };
    } catch (error) {
        kit.dispose();
        throw error;
    }
}
