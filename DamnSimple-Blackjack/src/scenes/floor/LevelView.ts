import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { BehindView } from "../../casino/floor/BehindView";
import { CasinoLevel, elevatorDoor } from "../../casino/floor/CasinoBuilding";
import { carCorners } from "../../casino/floor/CarPanel";
import { mapFloor } from "../../casino/floor/FloorRoute";
import { FloorWalker } from "../../casino/floor/FloorWalker";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { hasGames } from "../../games/GameFiles";
import { makeDisplay, makeDoors } from "./Elevator";
import { FloorKit } from "./FloorKit";
import { FloorModel } from "./FloorModel";
import { FloorHandlers, WalkControls } from "./WalkControls";

/** All the parts that change floors together. The camera, HUD and player session outlive them. */
export function drawLevel(
    camera: TargetCamera,
    eyes: ConstructorParameters<typeof WalkControls>[1],
    levels: readonly CasinoLevel[],
    level: CasinoLevel,
    handlers: FloorHandlers,
) {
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
        const controls = kit.own(new WalkControls(camera, eyes, layout, walker, handlers));
        return {
            level,
            door,
            panel: carCorners(door)[1],
            showDoors,
            display,
            walker,
            behind: new BehindView(layout),
            controls,
            standIns: model.standIns,
            dispose: () => kit.dispose(),
        };
    } catch (error) {
        kit.dispose();
        throw error;
    }
}
