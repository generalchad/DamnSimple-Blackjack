import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { DOOR_HEIGHT, DOOR_SIGN, signOffset } from "../../casino/floor/FloorSurfaces";
import { SIGN_BOARD_COLOR } from "../../casino/floor/SignColors";
import { FloorKit, SurfaceBatch, toScene } from "./FloorKit";
import { BULB_ROW_LENGTH } from "./NeonLights";
import { signSpots } from "./RoomShells";
import { ROOM_STYLES } from "./RoomStyles";

const { width: SIGN_WIDTH, height: SIGN_HEIGHT, depth: SIGN_DEPTH } = DOOR_SIGN;
const SIGN_PIXELS = 1024;
export const SIGN_MIDDLE = DOOR_HEIGHT + 0.12 + SIGN_HEIGHT / 2;
const BULB_BAND = 0.09;

/**
 * Hangs a sign over each side of every doorway, naming the room it leads to in that room's own style.
 * @param hasDial Whether the elevator's own sign shows where the car is, which is drawn with the car.
 */
export function buildDoorSigns(kit: FloorKit, layout: FloorLayout, bulbs: DynamicTexture, hasDial: boolean): void {
    const bulbRows = new SurfaceBatch();
    const boards = kit.material("signBoard", { color: SIGN_BOARD_COLOR, glow: 0.6 });
    bulbs.uScale = 1 / BULB_ROW_LENGTH;
    signSpots(layout).forEach(({ name, look, side: { doorway, facing, path, room } }, index) => {
        const { paintSign } = ROOM_STYLES[look.style];
        const isDial = hasDial && room.id === "entrance";
        const out = signOffset(path) + SIGN_DEPTH / 2;
        const turn = Math.atan2(facing.x, facing.z);
        const x = doorway.centre.x + facing.x * out;
        const z = doorway.centre.z + facing.z * out;
        const board = kit.place(
            MeshBuilder.CreateBox(
                `signBoard${index}`,
                { width: toScene(SIGN_WIDTH), height: toScene(SIGN_HEIGHT), depth: toScene(SIGN_DEPTH) },
                kit.scene,
            ),
            boards,
        );
        placeFacing(board, x, SIGN_MIDDLE, z, turn);

        const height = Math.round((SIGN_PIXELS * SIGN_HEIGHT) / SIGN_WIDTH);
        const faceOut = SIGN_DEPTH / 2 + 0.01;
        if (!isDial) {
            const words = kit.texture(`sign-${look.style}-${name}-${look.neon}`, SIGN_PIXELS, height, (ctx) =>
                paintSign(ctx, name, look, SIGN_PIXELS, height),
            );
            const face = kit.place(
                MeshBuilder.CreatePlane(
                    `signFace${index}`,
                    { width: toScene(SIGN_WIDTH), height: toScene(SIGN_HEIGHT) },
                    kit.scene,
                ),
                kit.lightMaterial(`sign-${index}`, words),
            );
            // A plane's front looks along -Z, so it turns to face the player.
            placeFacing(face, x + facing.x * faceOut, SIGN_MIDDLE, z + facing.z * faceOut, turn + Math.PI);
        }
        if (!isDial && look.style !== "googie") {
            // Only the casino's own signs have bulbs.
            return;
        }
        const across = { x: facing.z, z: -facing.x };
        const edge = SIGN_WIDTH / 2;
        const bulbOut = SIGN_DEPTH / 2 + 0.02;
        const at = (sideways: number) => ({
            x: x + facing.x * bulbOut + across.x * sideways,
            z: z + facing.z * bulbOut + across.z * sideways,
        });
        const half = SIGN_HEIGHT / 2;
        bulbRows.addStrip(at(-edge), at(edge), SIGN_MIDDLE + half - BULB_BAND, SIGN_MIDDLE + half, facing);
        bulbRows.addStrip(at(edge), at(-edge), SIGN_MIDDLE - half, SIGN_MIDDLE - half + BULB_BAND, facing);
    });
    kit.surface("signBulbs", bulbRows, kit.material("signBulbs", { texture: bulbs, glow: 1 }));
}

function placeFacing(mesh: Mesh, x: number, y: number, z: number, turn: number): void {
    mesh.position.set(toScene(x), toScene(y), toScene(z));
    mesh.rotation.y = turn;
    mesh.freezeWorldMatrix();
}
