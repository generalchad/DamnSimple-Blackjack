import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { FlatVector, Lift } from "../../casino/motion/FlatSurface";
import type { PoolTable } from "../../games/pool/rules/PoolTable";
import { Theme } from "../../ui/Theme";
import type { ShadowSpot } from "../figures/SoftShadows";
import { toScene } from "../floor/FloorKit";

const COLORS = ["#F7F1E1", "#F2B81E", "#1F4FB5", "#D32B2B", "#5C2A86", "#EF6C1F", "#14713F", "#7A1D25", "#141414"];
const BRITISH = { red: "#C71F2D", yellow: "#F4C81E" };
const PICTURE = { width: 256, height: 128 };
/** How fast a ball that dropped shrinks out of sight, in seconds. */
const DROP_SECONDS = 0.22;
/** How long a ball that left the table is seen to fall and bounce, and how much of its speed the carpet leaves it. */
const FALL = { seconds: 1.6, bounce: 0.35, drag: 0.6 };
const GRAVITY = 9.81;
/** A shadow gets wider for each metre that a ball is above the cloth. */
const SHADOW_SPREAD = 5;

/** A ball on its way to the floor. Metres and seconds. */
interface FallingBall {
    seconds: number;
    velocity: FlatVector;
    rising: number;
}

/** The balls of one set, which roll as they move. */
export class PoolBalls {
    private readonly meshes: Mesh[];
    private readonly pictures: (DynamicTexture | StandardMaterial)[] = [];
    private readonly drops = new Map<number, number>();
    private readonly falls = new Map<number, FallingBall>();

    /**
     * @param floor How far the floor is below the cloth, in metres.
     * @param isBritish Reds and yellows without numbers, in place of numbered solids and stripes.
     */
    constructor(
        felt: TransformNode,
        private readonly floor: number,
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
        this.falls.clear();
        this.meshes.forEach((mesh, ball) => {
            const place = places[ball] ?? null;
            mesh.setEnabled(place !== null);
            mesh.scaling.setAll(1);
            if (place !== null) {
                mesh.position.set(toScene(place.x), toScene(this.radiusOf(ball)), toScene(place.z));
            }
        });
    }

    /** Rolls a ball on to a place, or lets it turn on through the air at some height above the cloth. */
    public roll(ball: number, { x, z }: FlatVector, height = 0): void {
        const mesh = this.meshes[ball];
        mesh.position.y = toScene(this.radiusOf(ball) + height);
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

    /** Lets a ball that flew over the cushions fall to the floor. */
    public fall(ball: number, place: FlatVector, velocity: FlatVector, lift: Lift): void {
        this.roll(ball, place, lift.height);
        this.falls.set(ball, { seconds: 0, velocity, rising: lift.speed });
    }

    public get isFalling(): boolean {
        return this.falls.size > 0;
    }

    /** Where every ball on the table is now, in metres, and how large its shadow is. */
    public get spots(): readonly ShadowSpot[] {
        return this.meshes.flatMap(({ position: { x, y, z } }, ball) => {
            const isThere = this.meshes[ball].isEnabled() && !this.drops.has(ball) && !this.falls.has(ball);
            const radius = this.radiusOf(ball);
            const height = Math.max(0, y / toScene(1) - radius);
            const place = { x: x / toScene(1), z: z / toScene(1) };
            return isThere ? [{ place, radius: radius * (1 + SHADOW_SPREAD * height) }] : [];
        });
    }

    public update(seconds: number): void {
        for (const [ball, fall] of this.falls) {
            this.stepFall(ball, fall, seconds);
        }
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

    private stepFall(ball: number, fall: FallingBall, seconds: number): void {
        const { position, scaling } = this.meshes[ball];
        const lowest = -this.floor;
        fall.seconds += seconds;
        let height = position.y / toScene(1) - this.radiusOf(ball) + fall.rising * seconds;
        fall.rising -= GRAVITY * seconds;
        if (height < lowest) {
            height = lowest;
            fall.rising = Math.abs(fall.rising) * FALL.bounce;
            fall.velocity = { x: fall.velocity.x * FALL.drag, z: fall.velocity.z * FALL.drag };
        }
        const { x, z } = fall.velocity;
        this.roll(ball, { x: position.x / toScene(1) + x * seconds, z: position.z / toScene(1) + z * seconds }, height);
        const left = FALL.seconds - fall.seconds;
        scaling.setAll(Math.min(1, Math.max(0.01, left / DROP_SECONDS)));
        if (left <= 0) {
            this.meshes[ball].setEnabled(false);
            this.falls.delete(ball);
        }
    }

    public dispose(): void {
        this.meshes.forEach((mesh) => mesh.dispose());
        this.pictures.forEach((picture) => picture.dispose());
    }
}
