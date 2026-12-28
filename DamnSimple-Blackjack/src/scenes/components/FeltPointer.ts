import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

export interface PagePoint {
    /** In CSS pixels, as pointer events have them. */
    readonly clientX: number;
    readonly clientY: number;
}

/**
 * The place on a table under the pointer, whichever way the table and the camera are turned. Null when the pointer
 * is over none of it.
 * @param felt The node the table hangs from, with its felt at height 0.
 * @param height How far above the felt to look, for something that is held over it.
 */
export function pointOnTable(
    felt: TransformNode,
    { clientX, clientY }: PagePoint,
    height = 0,
): { x: number; z: number } | null {
    const scene = felt.getScene();
    const canvas = scene.getEngine().getInputElementClientRect();
    if (canvas === null) {
        return null;
    }
    const ray = scene.createPickingRay(
        clientX - canvas.left,
        clientY - canvas.top,
        Matrix.Identity(),
        scene.activeCamera,
    );
    const toTable = Matrix.Invert(felt.getWorldMatrix());
    const eye = Vector3.TransformCoordinates(ray.origin, toTable);
    const sight = Vector3.TransformNormal(ray.direction, toTable);
    const reach = (height - eye.y) / sight.y;
    return reach > 0 ? { x: eye.x + sight.x * reach, z: eye.z + sight.z * reach } : null;
}
