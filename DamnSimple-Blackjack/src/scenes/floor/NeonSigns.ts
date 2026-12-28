import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { DOOR_HEIGHT, DOOR_SIGN, signOffset } from "../../casino/floor/FloorSurfaces";
import { SIGN_BOARD_COLOR } from "../../casino/floor/SignColors";
import { Dial, paintDial } from "./Elevator";
import { FloorKit, SurfaceBatch, toScene } from "./FloorKit";
import { BULB_ROW_LENGTH, paintNeon } from "./NeonLights";
import { signSpots } from "./RoomShells";

const { width: SIGN_WIDTH, height: SIGN_HEIGHT, depth: SIGN_DEPTH } = DOOR_SIGN;
const SIGN_PIXELS = 1024;
const SIGN_MIDDLE = DOOR_HEIGHT + 0.12 + SIGN_HEIGHT / 2;
const BULB_BAND = 0.09;

/** Hangs a lit sign over each side of every doorway, naming the room it leads to. */
export function buildDoorSigns(kit: FloorKit, layout: FloorLayout, bulbs: DynamicTexture, dial?: Dial): void {
    const bulbRows = new SurfaceBatch();
    const boards = kit.material("signBoard", { color: SIGN_BOARD_COLOR, glow: 0.6 });
    bulbs.uScale = 1 / BULB_ROW_LENGTH;
    signSpots(layout).forEach(({ name, color, side: { doorway, facing, path, room } }, index) => {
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
        const words =
            dial && room.id === "entrance"
                ? kit.texture(`dial-${dial.current}`, SIGN_PIXELS, height, (ctx) => paintDial(ctx, dial))
                : kit.texture(`sign-${name}-${color}`, SIGN_PIXELS, height, (ctx) =>
                      paintNeon(ctx, name, color, {
                          x: SIGN_PIXELS / 2,
                          y: height / 2,
                          maxWidth: SIGN_PIXELS * 0.8,
                          size: 150,
                      }),
                  );
        const face = kit.place(
            MeshBuilder.CreatePlane(
                `signFace${index}`,
                { width: toScene(SIGN_WIDTH), height: toScene(SIGN_HEIGHT) },
                kit.scene,
            ),
            kit.lightMaterial(`sign-${index}`, words),
        );
        const faceOut = SIGN_DEPTH / 2 + 0.01;
        // A plane's front looks along -Z, so it turns to face the player.
        placeFacing(face, x + facing.x * faceOut, SIGN_MIDDLE, z + facing.z * faceOut, turn + Math.PI);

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
