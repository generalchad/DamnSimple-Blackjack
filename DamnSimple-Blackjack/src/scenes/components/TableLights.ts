import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Theme } from "../../ui/Theme";
import { FLOOR_LAYER } from "../SceneLayers";

const LAMP_CONE_ANGLE = 1.45;
const LAMP_FALLOFF_EXPONENT = 5;

/**
 * Lights a table that someone plays at, and its cards and chips: dimly all round, with one warm lamp over the felt,
 * so that the table sits in a pool of light. Nothing on the casino floor's own layer is lit.
 */
export function createTableLights(root: TransformNode): { ambient: HemisphericLight; lamp: SpotLight } {
    const scene = root.getScene();
    const ambient = new HemisphericLight("ambientLight", new Vector3(0, 1, 0), scene);
    ambient.intensity = 0.32;
    ambient.diffuse = Color3.FromHexString(Theme.color.text);
    ambient.specular = Color3.Black();
    ambient.groundColor = Color3.FromHexString(Theme.color.walnutDark).scale(0.35);

    const lamp = new SpotLight(
        "tableLamp",
        new Vector3(0, 11, 0.4),
        new Vector3(0, -1, 0),
        LAMP_CONE_ANGLE,
        LAMP_FALLOFF_EXPONENT,
        scene,
    );
    lamp.intensity = 1.3;
    lamp.diffuse = Color3.FromHexString(Theme.color.lamp);
    lamp.specular = Color3.FromHexString(Theme.color.lamp).scale(0.35);
    for (const light of [ambient, lamp]) {
        light.parent = root;
        light.excludeWithLayerMask = FLOOR_LAYER;
    }
    return { ambient, lamp };
}
