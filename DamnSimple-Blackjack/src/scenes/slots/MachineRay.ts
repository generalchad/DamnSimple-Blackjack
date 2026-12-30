import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import type { PagePoint } from "../components/FeltPointer";
import type { Point } from "../figures/Space";

/**
 * Where a player looks from and which way, through a point on the page. In metres.
 * @param machine The node that the machine hangs from, in the middle of its place on the floor.
 */
export function lookThrough(
    machine: TransformNode,
    { clientX, clientY }: PagePoint,
): { readonly eye: Point; readonly way: Point } | null {
    const scene = machine.getScene();
    const canvas = scene.getEngine().getInputElementClientRect();
    if (canvas === null) {
        return null;
    }
    const { origin, direction } = scene.createPickingRay(
        clientX - canvas.left,
        clientY - canvas.top,
        Matrix.Identity(),
        scene.activeCamera,
    );
    const toMachine = Matrix.Invert(machine.getWorldMatrix());
    return {
        eye: Vector3.TransformCoordinates(origin, toMachine).scaleInPlace(1 / SCENE_UNITS_PER_METRE),
        way: Vector3.TransformNormal(direction, toMachine).normalize(),
    };
}
