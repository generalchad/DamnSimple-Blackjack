import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { PoolTable } from "../../games/pool/rules/PoolTable";
import { Theme } from "../../ui/Theme";
import type { ShadowSpot } from "../cues/SoftShadows";
import { toScene } from "../floor/FloorKit";

const COLORS = ["#F7F1E1", "#F2B81E", "#1F4FB5", "#D32B2B", "#5C2A86", "#EF6C1F", "#14713F", "#7A1D25", "#141414"];
const BRITISH = { red: "#C71F2D", yellow: "#F4C81E" };
const PICTURE = { width: 256, height: 128 };
/** How fast a ball that dropped shrinks out of sight, in seconds. */
const DROP_SECONDS = 0.22;

/** The balls of one set, which roll as they move. */
export class PoolBalls {
    private readonly meshes: Mesh[];
    private readonly pictures: (DynamicTexture | StandardMaterial)[] = [];
    private readonly drops = new Map<number, number>();

    /** @param isBritish Reds and yellows without numbers, in place of numbered solids and stripes. */
    constructor(
        felt: TransformNode,
        private readonly table: PoolTable,
        private readonly isBritish: boolean,
        count: number,
    ) {
        const scene = felt.getScene();
        this.meshes = Array.from({ length: count }, (_, ball) => {
            const mesh = MeshBuilder.CreateSphere(
                `poolBall${ball}`,
                { diameter: toScene(this.radiusOf(ball) * 2), segments: 20 },
                scene,
            );
            mesh.parent = felt;
            mesh.isPickable = false;
            const material = new StandardMaterial(`poolBall${ball}`, scene);
            const picture = new DynamicTexture(`poolBall${ball}`, PICTURE, scene, true);
            this.paint(picture.getContext() as unknown as CanvasRenderingContext2D, ball);
            picture.update();
            material.diffuseTexture = picture;
            material.specularColor = Color3.White().scale(0.7);
            material.specularPower = 90;
            material.emissiveColor = Color3.White().scale(0.12);
            mesh.material = material;
            this.pictures.push(picture, material);
            // The number faces up until the ball first rolls.
            mesh.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, Math.PI / 2, 0);
            return mesh;
        });
    }

    private radiusOf(ball: number): number {
        return ball === 0 ? this.table.cueBallRadius : this.table.ballRadius;
    }

    private paint(ctx: CanvasRenderingContext2D, ball: number): void {
        const { width, height } = PICTURE;
        const isStripe = ball > 8 && !this.isBritish;
        const fill = (color: string): void => {
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, width, height);
        };
        if (this.isBritish) {
            fill(ball === 0 ? COLORS[0] : ball === 8 ? COLORS[8] : ball < 8 ? BRITISH.red : BRITISH.yellow);
            return;
        }
        fill(isStripe ? COLORS[0] : COLORS[ball]);
        if (isStripe) {
            ctx.fillStyle = COLORS[ball - 8];
            ctx.fillRect(0, height * 0.24, width, height * 0.52);
        }
        if (ball === 0) {
            return;
        }
        for (const x of [width / 4, (width * 3) / 4]) {
            ctx.fillStyle = COLORS[0];
            ctx.beginPath();
            ctx.arc(x, height / 2, height * 0.17, 0, 2 * Math.PI);
            ctx.fill();
            ctx.fillStyle = "#141414";
            ctx.font = `${height * 0.24}px ${Theme.displayFontFamily}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(ball), x, height * 0.515);
        }
    }

    /** Puts every ball where it lies, without rolling it there. */
    public lay(places: readonly (FlatVector | null)[]): void {
        this.drops.clear();
        this.meshes.forEach((mesh, ball) => {
            const place = places[ball] ?? null;
            mesh.setEnabled(place !== null);
            mesh.scaling.setAll(1);
            if (place !== null) {
                mesh.position.set(toScene(place.x), toScene(this.radiusOf(ball)), toScene(place.z));
            }
        });
    }

    /** Rolls a ball on to a place. */
    public roll(ball: number, { x, z }: FlatVector): void {
        const mesh = this.meshes[ball];
        const next = new Vector3(toScene(x), mesh.position.y, toScene(z));
        const way = next.subtract(mesh.position);
        const distance = way.length();
        if (distance > 1e-6) {
            const axis = new Vector3(way.z / distance, 0, -way.x / distance);
            const turn = Quaternion.RotationAxis(axis, distance / toScene(this.radiusOf(ball)));
            mesh.rotationQuaternion = turn.multiply(mesh.rotationQuaternion!);
            mesh.position.copyFrom(next);
        }
    }

    public drop(ball: number, { x, z }: FlatVector): void {
        this.roll(ball, { x, z });
        this.drops.set(ball, 0);
    }

    /** Where every ball is now, in metres, and how large. Those that are dropping are not there any more. */
    public get spots(): readonly ShadowSpot[] {
        return this.meshes.flatMap(({ position: { x, z } }, ball) => {
            const isThere = this.meshes[ball].isEnabled() && !this.drops.has(ball);
            return isThere ? [{ place: { x: x / toScene(1), z: z / toScene(1) }, radius: this.radiusOf(ball) }] : [];
        });
    }

    public update(seconds: number): void {
        for (const [ball, since] of this.drops) {
            const share = Math.min(1, (since + seconds) / DROP_SECONDS);
            this.meshes[ball].scaling.setAll(1 - share * 0.85);
            if (share < 1) {
                this.drops.set(ball, since + seconds);
            } else {
                this.meshes[ball].setEnabled(false);
                this.drops.delete(ball);
            }
        }
    }

    public dispose(): void {
        this.meshes.forEach((mesh) => mesh.dispose());
        this.pictures.forEach((picture) => picture.dispose());
    }
}
