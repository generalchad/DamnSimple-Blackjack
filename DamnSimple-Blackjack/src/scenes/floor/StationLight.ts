import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Theme } from "../../ui/Theme";
import type { FloorKit } from "./FloorKit";

/** The light on everything that stands on the floor. It lights only the meshes it is told to. */
export function createStationLight(kit: FloorKit, name: string): DirectionalLight {
    // Slanted, so that upright surfaces catch some of it.
    const light = kit.own(new DirectionalLight(name, new Vector3(-0.35, -1, 0.5), kit.scene));
    light.diffuse = Color3.FromHexString(Theme.color.lamp);
    light.specular = light.diffuse.scale(0.3);
    light.intensity = 0.8;
    return light;
}
