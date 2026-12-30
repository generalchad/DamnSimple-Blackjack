import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import "@babylonjs/core/Meshes/thinInstanceMesh"; // mesh.thinInstanceSetBuffer
import type { BoardSpot } from "../../games/darts/rules/DartBoard";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "../floor/FloorKit";
import { pointOnBoard } from "./DartPlan";
import type { PlacedDart } from "./DartPose";

export interface DrawnDart extends PlacedDart {
    /** How far it is turned about its own length, in radians. */
    readonly roll: number;
}

const MOST_DARTS = 9;
const NUMBERS_PER_DART = 16;

/** All the darts at a board. Each kind of part draws in one go, however many there are. */
export class DartSet {
    public readonly meshes: readonly Mesh[];
    private readonly buffer = new Float32Array(MOST_DARTS * NUMBERS_PER_DART);

    constructor(private readonly kit: FloorKit) {
        this.meshes = this.createParts();
        for (const mesh of this.meshes) {
            // The copies are wherever the darts are, and never where the mesh itself is.
            mesh.alwaysSelectAsActiveMesh = true;
            mesh.thinInstanceSetBuffer("matrix", this.buffer, NUMBERS_PER_DART, false);
            mesh.setEnabled(false);
        }
    }

    /** The point is at 0, and the dart lies along +Z behind it. */
    private createParts(): Mesh[] {
        const { kit } = this;
        const rod = (start: number, end: number, near: number, far: number): Mesh => {
            const mesh = MeshBuilder.CreateCylinder(
                "dartPart",
                {
                    height: toScene(end - start),
                    diameterBottom: toScene(near * 2),
                    diameterTop: toScene(far * 2),
                    tessellation: 12,
                },
                kit.scene,
            );
            mesh.rotation.x = Math.PI / 2;
            mesh.position.z = toScene((start + end) / 2);
            return mesh;
        };
        const fin = (width: number, height: number): Mesh => {
            const mesh = MeshBuilder.CreateBox(
                "dartPart",
                { width: toScene(width), height: toScene(height), depth: toScene(0.034) },
                kit.scene,
            );
            mesh.position.z = toScene(0.142);
            return mesh;
        };
        const join = (parts: Mesh[], material: StandardMaterial): Mesh => kit.place(Mesh.MergeMeshes(parts)!, material);
        return [
            join(
                [rod(-0.006, 0.03, 0.0006, 0.0013), rod(0.082, 0.125, 0.0022, 0.0018)],
                kit.material("dartSteel", { color: "#C9CDD2", glow: 0.45, shine: 0.8 }),
            ),
            join(
                [rod(0.03, 0.082, 0.0034, 0.0034)],
                kit.material("dartBarrel", { color: Theme.color.brass, glow: 0.4, shine: 0.8 }),
            ),
            join(
                [fin(0.0016, 0.036), fin(0.036, 0.0016)],
                kit.material("dartFlight", { color: Theme.color.signRed, glow: 0.65 }),
            ),
        ];
    }

    /** Shows these darts, and no others. */
    public lay(darts: readonly DrawnDart[]): void {
        const shown = darts.slice(0, MOST_DARTS);
        shown.forEach(({ point, way, roll }, index) => {
            const turn = Quaternion.RotationYawPitchRoll(Math.atan2(-way.x, -way.z), Math.asin(way.y), roll);
            const place = new Vector3(toScene(point.x), toScene(point.y), toScene(point.z));
            Matrix.Compose(Vector3.OneReadOnly, turn, place).copyToArray(this.buffer, index * NUMBERS_PER_DART);
        });
        for (const mesh of this.meshes) {
            mesh.setEnabled(shown.length > 0);
            if (shown.length > 0) {
                mesh.thinInstanceCount = shown.length;
                mesh.thinInstanceBufferUpdated("matrix");
            }
        }
    }
}

/** A dart that sticks in the board, its tail a little up. No two hang quite the same way. */
export function stuckDart(spot: BoardSpot, index: number): DrawnDart {
    const [down, aside] = [0.1 + index * 0.04, (index - 1) * 0.07];
    return {
        point: pointOnBoard(spot),
        way: {
            x: -Math.sin(aside) * Math.cos(down),
            y: -Math.sin(down),
            z: -Math.cos(aside) * Math.cos(down),
        },
        roll: 0.4 + index,
    };
}

/** How high a dart rises above the straight way to where it sticks, in metres. */
const RISE = 0.05;

/** A dart on its way from the hand to where it sticks, by the share of the way that it has gone. */
export function flyingDart(from: PlacedDart, end: DrawnDart, share: number): DrawnDart {
    const mix = (a: number, b: number): number => a + (b - a) * share;
    const rise = 4 * RISE * share * (1 - share);
    const [x, z] = [end.point.x - from.point.x, end.point.z - from.point.z];
    const climb = end.point.y - from.point.y + 4 * RISE * (1 - 2 * share);
    const size = Math.hypot(x, climb, z);
    return {
        point: {
            x: mix(from.point.x, end.point.x),
            y: mix(from.point.y, end.point.y) + rise,
            z: mix(from.point.z, end.point.z),
        },
        way: { x: x / size, y: climb / size, z: z / size },
        roll: end.roll - (1 - share) * 4,
    };
}
