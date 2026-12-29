import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { Theme } from "../../ui/Theme";
import { toScene } from "../floor/FloorKit";

const LENGTH = 1.45;
/** From the tip: how much of the cue is the pale shaft, and how thick it is at each end. */
const SHAFT_SHARE = 0.55;
const TIP_RADIUS = 0.0062;
const JOINT_RADIUS = 0.0105;
const BUTT_RADIUS = 0.0145;
const FERRULE = 0.025;
/** The butt is held higher, so that the cue clears the cushions. */
const SLOPE = 0.075;
/** How far the tip is from the ball before the cue is pulled back, and how far the longest pull takes it. */
const REST_GAP = 0.02;
const LONGEST_PULL = 0.3;

/** The cue of the player whose shot it is. */
export class CueStick {
    private readonly root: TransformNode;
    private readonly parts: readonly Mesh[];
    private readonly materials: readonly StandardMaterial[];

    constructor(felt: TransformNode) {
        const scene = felt.getScene();
        this.root = new TransformNode("cueStick", scene);
        this.root.parent = felt;
        const wood = (name: string, color: string, shine: number): StandardMaterial => {
            const material = new StandardMaterial(name, scene);
            material.diffuseColor = Color3.FromHexString(color);
            material.specularColor = Color3.White().scale(shine);
            return material;
        };
        const maple = wood("cueShaft", "#E3C48F", 0.25);
        const butt = wood("cueButt", Theme.color.signRed, 0.5);
        const pale = wood("cueFerrule", "#F6F1E4", 0.2);
        this.materials = [maple, butt, pale];
        const joint = LENGTH * SHAFT_SHARE;
        this.parts = [
            this.piece(pale, 0, FERRULE, TIP_RADIUS, TIP_RADIUS),
            this.piece(maple, FERRULE, joint, TIP_RADIUS, JOINT_RADIUS),
            this.piece(butt, joint, LENGTH, JOINT_RADIUS, BUTT_RADIUS),
        ];
        this.hide();
    }

    /** Lies along -Z behind the tip, which is at 0. */
    private piece(material: StandardMaterial, start: number, end: number, near: number, far: number): Mesh {
        const mesh = MeshBuilder.CreateCylinder(
            "cuePart",
            {
                height: toScene(end - start),
                diameterTop: toScene(near * 2),
                diameterBottom: toScene(far * 2),
                tessellation: 14,
            },
            this.root.getScene(),
        );
        mesh.rotation.x = Math.PI / 2;
        mesh.position.z = toScene(-(start + end) / 2);
        mesh.parent = this.root;
        mesh.material = material;
        mesh.isPickable = false;
        return mesh;
    }

    /**
     * @param pull How far the cue is pulled back, from 0 to 1.
     * @param aside How far from the middle of the ball it strikes, to the right and up, in metres.
     */
    public show(
        ball: FlatVector,
        way: FlatVector,
        radius: number,
        pull: number,
        aside: { readonly right: number; readonly up: number },
    ): void {
        const back = radius + REST_GAP + pull * LONGEST_PULL;
        const height = radius + aside.up;
        this.root.setEnabled(true);
        this.root.position.set(
            toScene(ball.x - way.x * back + way.z * aside.right),
            toScene(height + back * SLOPE),
            toScene(ball.z - way.z * back - way.x * aside.right),
        );
        this.root.rotation.set(Math.atan(SLOPE), Math.atan2(way.x, way.z), 0);
    }

    public hide(): void {
        this.root.setEnabled(false);
    }

    public dispose(): void {
        this.parts.forEach((part) => part.dispose());
        this.materials.forEach((material) => material.dispose());
        this.root.dispose();
    }
}
