import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "../floor/FloorKit";
import { CUE_LENGTH, HeldCue } from "./FigurePose";
import type { Point } from "../figures/Space";

/** From the tip: how much of the cue is the pale shaft, and how thick it is at each end. */
const JOINT = CUE_LENGTH * 0.55;
const WRAP = { start: CUE_LENGTH * 0.72, end: CUE_LENGTH * 0.92 };
const TIP_RADIUS = 0.0062;
const JOINT_RADIUS = 0.0105;
const BUTT_RADIUS = 0.0145;
const LEATHER = 0.007;
const FERRULE = 0.028;
/** The rest: a brass cross on a long stick. */
const REST = { radius: 0.009, arm: 0.045, armRadius: 0.004, height: 0.03 };

export interface CueMaterials {
    readonly maple: StandardMaterial;
    readonly butt: StandardMaterial;
    readonly wrap: StandardMaterial;
    readonly ferrule: StandardMaterial;
    readonly leather: StandardMaterial;
    readonly brass: StandardMaterial;
}

export function createCueMaterials(kit: FloorKit): CueMaterials {
    return {
        maple: kit.material("cueShaft", { color: "#E3C48F", glow: 0.18, shine: 0.3 }),
        butt: kit.material("cueButt", { color: Theme.color.signRed, glow: 0.12, shine: 0.6 }),
        wrap: kit.material("cueWrap", { color: "#1D1A18", glow: 0.1, shine: 0.1 }),
        ferrule: kit.material("cueFerrule", { color: "#F6F1E4", glow: 0.25, shine: 0.3 }),
        leather: kit.material("cueTip", { color: "#2F6FA8", glow: 0.2 }),
        brass: kit.material("cueBrass", { color: Theme.color.brass, glow: 0.2, shine: 0.7 }),
    };
}

/** A round stick along -Z from its start, which is at 0. */
function stick(
    kit: FloorKit,
    parent: TransformNode,
    material: StandardMaterial,
    [start, end]: readonly [number, number],
    [near, far]: readonly [number, number],
): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
        "cuePart",
        {
            height: toScene(end - start),
            diameterTop: toScene(near * 2),
            diameterBottom: toScene(far * 2),
            tessellation: 14,
        },
        kit.scene,
    );
    kit.place(mesh, material);
    mesh.parent = parent;
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = toScene(-(start + end) / 2);
    return mesh;
}

function point(node: TransformNode, at: Point, way: Point): void {
    node.position.set(toScene(at.x), toScene(at.y), toScene(at.z));
    node.rotation.set(-Math.asin(Math.max(-1, Math.min(1, way.y))), Math.atan2(way.x, way.z), 0);
}

/** One player's cue, and the rest that goes under it for a ball that is far away. */
export class CueStick {
    public readonly meshes: readonly Mesh[];
    private readonly cue: TransformNode;
    private readonly rest: TransformNode;
    private readonly extension: Mesh;
    private readonly restStick: Mesh;

    /** @param kit Its root is on the floor in the middle of the table. */
    constructor(kit: FloorKit, { maple, butt, wrap, ferrule, leather, brass }: CueMaterials) {
        this.cue = kit.hang(new TransformNode("cueStick", kit.scene));
        this.rest = kit.hang(new TransformNode("cueRest", kit.scene));
        const radiusAt = (distance: number): number =>
            JOINT_RADIUS + ((BUTT_RADIUS - JOINT_RADIUS) * (distance - JOINT)) / (CUE_LENGTH - JOINT);
        const part = (
            material: StandardMaterial,
            ends: readonly [number, number],
            radii: readonly [number, number],
        ): Mesh => stick(kit, this.cue, material, ends, radii);
        const [wrapNear, wrapFar] = [radiusAt(WRAP.start), radiusAt(WRAP.end)];
        this.extension = stick(kit, this.cue, butt, [0, 1], [BUTT_RADIUS * 0.96, BUTT_RADIUS * 1.05]);
        this.restStick = stick(kit, this.rest, maple, [0, 1], [REST.radius * 0.8, REST.radius]);
        const arms = [-1, 1].map((side) => {
            const arm = MeshBuilder.CreateBox(
                "restArm",
                { width: toScene(REST.arm), height: toScene(REST.armRadius * 2), depth: toScene(REST.armRadius * 2) },
                kit.scene,
            );
            kit.place(arm, brass);
            arm.parent = this.rest;
            arm.rotation.z = (side * Math.PI) / 4;
            arm.position.y = toScene(REST.height * 0.45);
            return arm;
        });
        this.meshes = [
            part(leather, [0, LEATHER], [TIP_RADIUS * 0.8, TIP_RADIUS]),
            part(ferrule, [LEATHER, FERRULE], [TIP_RADIUS, TIP_RADIUS]),
            part(maple, [FERRULE, JOINT], [TIP_RADIUS, JOINT_RADIUS]),
            part(brass, [JOINT, JOINT + 0.012], [JOINT_RADIUS * 1.06, JOINT_RADIUS * 1.06]),
            part(butt, [JOINT + 0.012, WRAP.start], [JOINT_RADIUS, wrapNear]),
            part(wrap, [WRAP.start, WRAP.end], [wrapNear, wrapFar]),
            part(butt, [WRAP.end, CUE_LENGTH], [wrapFar, BUTT_RADIUS]),
            this.extension,
            this.restStick,
            ...arms,
        ];
        this.rest.setEnabled(false);
    }

    public hold({ tip, way, length }: HeldCue, rest: { readonly head: Point; readonly end: Point } | null): void {
        point(this.cue, tip, way);
        const extra = length - CUE_LENGTH;
        this.extension.setEnabled(extra > 0.01);
        this.extension.scaling.y = Math.max(0.001, extra);
        this.extension.position.z = toScene(-(CUE_LENGTH + extra / 2));
        this.rest.setEnabled(rest !== null && this.cue.isEnabled());
        if (rest !== null) {
            const { head, end } = rest;
            const size = Math.hypot(head.x - end.x, head.y - end.y, head.z - end.z);
            point(this.rest, head, {
                x: (head.x - end.x) / size,
                y: (head.y - end.y) / size,
                z: (head.z - end.z) / size,
            });
            this.restStick.scaling.y = size;
            this.restStick.position.z = toScene(-size / 2);
        }
    }

    public setShown(isShown: boolean): void {
        this.cue.setEnabled(isShown);
        this.rest.setEnabled(isShown && this.rest.isEnabled());
    }
}
