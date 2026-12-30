import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VIEW_DISTANCE } from "../../casino/floor/FloorView";
import { FloorKit, toScene } from "../floor/FloorKit";
import { FLOOR_LAYER } from "../SceneLayers";
import { NO_SHIFT, Sight } from "../seats/Sight";
import { EYE_HEIGHT, FeltFrame } from "./FeltFraming";

/** In metres. A player's own hands can be this near. */
export const NEAREST_VIEW = 0.05;

/** The eyes of a player who looks straight down at a table. Move it with a `FeltFrame`. */
export function createFeltCamera(kit: FloorKit, name: string, felt: TransformNode): UniversalCamera {
    const camera = kit.own(new UniversalCamera(name, new Vector3(0, EYE_HEIGHT, 0), kit.scene));
    camera.parent = felt;
    // Only once, straight down. Moving the camera afterwards keeps the way it faces.
    camera.setTarget(Vector3.Zero());
    camera.minZ = toScene(NEAREST_VIEW);
    camera.maxZ = toScene(VIEW_DISTANCE);
    camera.layerMask |= FLOOR_LAYER;
    return camera;
}

/** What such a player sees, as the seats of a table have it. */
export function sightFromAbove({ fieldOfView, z }: FeltFrame): Sight {
    return { eye: { x: 0, y: EYE_HEIGHT, z }, yaw: Math.PI, pitch: Math.PI / 2, fieldOfView, shift: NO_SHIFT };
}

/** The width of the screen for its height. */
export function screenAspect(kit: FloorKit): number {
    const engine = kit.scene.getEngine();
    return engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
}
