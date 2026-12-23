import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { DOOR_HEIGHT, DOOR_SIGN, signOffset } from "../../casino/floor/FloorSurfaces";
import { SIGN_BOARD_COLOR } from "../../casino/floor/SignColors";
import { Theme } from "../../ui/Theme";
import { WELCOME_SIGN } from "../../ui/WelcomeSignLayout";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { FloorKit, SurfaceBatch, toScene } from "./FloorKit";
import { signSpots } from "./RoomShells";

const { width: SIGN_WIDTH, height: SIGN_HEIGHT, depth: SIGN_DEPTH } = DOOR_SIGN;
const SIGN_PIXELS = 1024;
const SIGN_MIDDLE = DOOR_HEIGHT + 0.12 + SIGN_HEIGHT / 2;
const BULB_BAND = 0.09;
const BULB_SPACING = 0.11;
const BULB_PIXELS = 32;
const { phases, stepMs } = WELCOME_SIGN.marquee;

/** Paints words as a lit glass tube: a wide glow, the colour, then a pale core. */
export function paintNeon(
    ctx: CanvasRenderingContext2D,
    text: string,
    color: string,
    { x, y, maxWidth, size }: { x: number; y: number; maxWidth: number; size: number },
): void {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.font = `${size}px ${Theme.signFontFamily}`;
    const scale = Math.min(1, maxWidth / ctx.measureText(text).width);
    ctx.font = `${size * scale}px ${Theme.signFontFamily}`;
    ctx.shadowColor = color;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    for (const blur of [48, 24]) {
        ctx.shadowBlur = blur;
        ctx.lineWidth = 5;
        ctx.strokeText(text, x, y);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = Theme.color.signFace;
    ctx.fillText(text, x, y);
    ctx.restore();
}

function paintBulbs(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = Theme.color.walnutDark;
    ctx.fillRect(0, 0, BULB_PIXELS * phases, BULB_PIXELS);
    for (let bulb = 0; bulb < phases; bulb++) {
        const isLit = bulb === 0;
        ctx.save();
        ctx.fillStyle = isLit ? Theme.color.bulbLit : Theme.color.bulbDim;
        ctx.shadowColor = Theme.color.bulbGlow;
        ctx.shadowBlur = isLit ? 10 : 0;
        ctx.beginPath();
        ctx.arc((bulb + 0.5) * BULB_PIXELS, BULB_PIXELS / 2, BULB_PIXELS * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

/** A row of marquee bulbs that chases along any surface it is painted on. */
export function createChasingBulbs(kit: FloorKit): DynamicTexture {
    const bulbs = kit.texture("marqueeBulbs", BULB_PIXELS * phases, BULB_PIXELS, paintBulbs);
    if (!prefersReducedMotion()) {
        const observer = kit.scene.onBeforeRenderObservable.add(() => {
            bulbs.uOffset = -Math.floor(performance.now() / stepMs) / phases;
        });
        kit.own({ dispose: () => kit.scene.onBeforeRenderObservable.remove(observer) });
    }
    return bulbs;
}

/** The length in metres that one repeat of the bulb row covers. */
export const BULB_ROW_LENGTH = BULB_SPACING * phases;

/** Hangs a lit sign over each side of every doorway, naming the room it leads to. */
export function buildDoorSigns(kit: FloorKit, layout: FloorLayout, bulbs: DynamicTexture): void {
    const bulbRows = new SurfaceBatch();
    const boards = kit.material("signBoard", { color: SIGN_BOARD_COLOR, glow: 0.6 });
    bulbs.uScale = 1 / BULB_ROW_LENGTH;
    signSpots(layout).forEach(({ name, color, side: { doorway, facing, path } }, index) => {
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
        const words = kit.texture(`sign-${name}-${color}`, SIGN_PIXELS, height, (ctx) =>
            paintNeon(ctx, name, color, { x: SIGN_PIXELS / 2, y: height / 2, maxWidth: SIGN_PIXELS * 0.8, size: 150 }),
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
