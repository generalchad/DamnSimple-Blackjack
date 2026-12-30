import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Theme } from "../../ui/Theme";
import { STOOL_HEIGHT } from "../figures/Sitting";
import { FloorKit, toScene } from "./FloorKit";

type Outline = readonly (readonly [radius: number, height: number])[];

const TOP = STOOL_HEIGHT;
const CUSHION: Outline = [
    [0.185, TOP - 0.09],
    [0.2, TOP - 0.065],
    [0.2, TOP - 0.03],
    [0.18, TOP - 0.008],
    [0.13, TOP],
    [0, TOP + 0.002],
];
const FRAME: Outline = [
    [0.19, 0],
    [0.19, 0.012],
    [0.14, 0.03],
    [0.05, 0.045],
    [0.03, 0.08],
    [0.03, TOP - 0.15],
    [0.06, TOP - 0.12],
    [0.2, TOP - 0.115],
    [0.2, TOP - 0.09],
    [0, TOP - 0.09],
];

/** The stool that players sit on, as meshes that `FloorKit.repeat` can stand at every place. */
export function buildStool(kit: FloorKit, brass: StandardMaterial): Mesh[] {
    const cushion = kit.material("stoolSeat", { color: Theme.color.signRed, glow: 0.15, shine: 0.5 });
    const turned = (name: string, outline: Outline, material: StandardMaterial): Mesh => {
        const shape = outline.map(([radius, height]) => new Vector3(toScene(radius), toScene(height), 0));
        return kit.place(MeshBuilder.CreateLathe(name, { shape, tessellation: 24 }, kit.scene), material);
    };
    return [turned("stoolSeat", CUSHION, cushion), turned("stoolFrame", FRAME, brass)];
}
