import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { FloorLayout } from "../../casino/floor/FloorLayout";
import { DOOR_SIGN, isOutdoors, signHeights, signOffset, spaceBeside } from "../../casino/floor/FloorSurfaces";
import { SIGN_BOARD_COLOR } from "../../casino/floor/SignColors";
import { insetOutline, spreadAlong } from "../../casino/floor/SignShapes";
import { SIGN_STEP_MS, litWords } from "../../casino/floor/SignWords";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { FloorKit, ScenePoint, SurfaceBatch, toScene } from "./FloorKit";
import { signSpots } from "./RoomShells";
import { DIAL_BOARD, SIGN_DESIGNS } from "./SignDesigns";
import { BULB_HALO, bulbTurns, Cell, paintPicture, PicturePlan, planPicture, SignText } from "./SignPicture";

const { depth: SIGN_DEPTH } = DOOR_SIGN;
/** How far below the sign's usual board the bulbs under it reach, in metres. */
const BELOW = 0.13;
const BELOW_CEILING = 0.12;
/** How far each layer stands out before the board. */
const OUT = { bulbs: 0.018, words: 0.035, emblems: 0.1 };
/** A cut-out near a corner of the room shrinks so far that it leaves this much of the sign free. */
const LEAST_ACROSS = 0.8;
/** The bulbs step twice as often as the words. */
const BULB_STEP_MS = SIGN_STEP_MS / 2;
/** A piece of the sign's front, in metres from its middle. */
interface Piece {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly out: number;
}

interface LitSign {
    readonly face: Mesh;
    readonly plan: PicturePlan;
    /** Which part of the picture each piece shows at a step of the bulbs. */
    readonly cellsAt: (step: number) => readonly Cell[];
}

/**
 * Hangs a sign over each side of every doorway, naming the room it leads to. Every kind of room has a sign of its own
 * shape, colours, letters and bulbs, with two large cut-outs past its ends.
 * @param hasDial Whether the elevator's own sign shows where the car is, which is drawn with the car.
 */
export function buildDoorSigns(kit: FloorKit, layout: FloorLayout, hasDial: boolean): void {
    const boards = kit.material("signBoard", { color: SIGN_BOARD_COLOR, glow: 0.6 });
    // Words are measured before their picture is made, because they decide how large it is.
    const ruler = document.createElement("canvas").getContext("2d");
    if (ruler === null) {
        return;
    }
    const signs = signSpots(layout).map(({ name, look, side: { doorway, facing, path, room } }, index): LitSign => {
        const text: SignText | null =
            hasDial && room.id === "entrance" ? null : { name, emblem: look.emblem, neon: look.neon };
        const design = text === null ? DIAL_BOARD : SIGN_DESIGNS[text.emblem];
        const bottom = signHeights(doorway).bottom - BELOW;
        // Outdoors, a sign may stand above the hedge, with only sky over it.
        const highest = isOutdoors(room) ? Number.POSITIVE_INFINITY : room.height - BELOW_CEILING;
        const scale = Math.min(1, (highest - bottom) / design.height);
        const back = signOffset(path);
        const front = back + SIGN_DEPTH;
        const across = { x: facing.z, z: -facing.x };
        /** @param right To the reader's right of the sign's middle, and up from it. */
        const at = (right: number, up: number, out: number): ScenePoint => ({
            x: doorway.centre.x + facing.x * out - across.x * right,
            y: bottom + (design.height * scale) / 2 + up,
            z: doorway.centre.z + facing.z * out - across.z * right,
        });

        const plan = planPicture(ruler, text);
        const picture = kit.texture(pictureKey(text), plan.width, plan.height, (ctx) => paintPicture(ctx, text, plan));

        const edge = new SurfaceBatch();
        const outline = plan.outline.map(([x, y]) => [x * scale, y * scale] as const);
        outline.forEach(([x, y], corner) => {
            const [nextX, nextY] = outline[(corner + 1) % outline.length];
            edge.addPicture([at(x, y, back), at(nextX, nextY, back), at(nextX, nextY, front), at(x, y, front)], {
                from: 0,
                to: 1,
                low: 0,
                high: 1,
            });
        });
        kit.surface(`signBoard${index}`, edge, boards);

        const largest = 2 * (highest - at(0, 0, 0).y);
        const reach = (way: 1 | -1, most: number): number =>
            spaceBeside(room, at(0, 0, front + OUT.emblems), { x: -across.x * way, z: -across.z * way }, most);
        const { pieces, cellsAt } = layOutPieces(text, plan, {
            largest: largest / scale,
            reach: (way, most) => reach(way, most * scale) / scale,
            index,
        });
        const face = kit.place(new Mesh(`signFace${index}`, kit.scene), kit.lightMaterial(`sign-${index}`, picture));
        shapeFace(face, pieces, cornersOf(cellsAt(0), plan), scale);
        const { x, y, z } = at(0, 0, front + 0.005);
        face.position.set(toScene(x), toScene(y), toScene(z));
        // Its front looks along -Z, so it turns to face the player.
        face.rotation.y = Math.atan2(facing.x, facing.z) + Math.PI;
        face.freezeWorldMatrix();
        return { face, plan, cellsAt };
    });
    runLights(kit, signs);
}

function pictureKey(text: SignText | null): string {
    return text === null ? "sign-dial" : `sign-${text.emblem}-${text.name}-${text.neon}`;
}

/** Everything on the front of a sign, from the back to the front, and what each piece shows at a time. */
function layOutPieces(
    text: SignText | null,
    plan: PicturePlan,
    { largest, reach, index }: { largest: number; reach: (way: 1 | -1, most: number) => number; index: number },
): { readonly pieces: readonly Piece[]; readonly cellsAt: LitSign["cellsAt"] } {
    const design = text === null ? DIAL_BOARD : SIGN_DESIGNS[text.emblem];
    const { radius, gap, colors, way } = design.bulbs;
    const bulbs = spreadAlong(insetOutline(plan.outline, radius * 1.55), gap, lowestCommon(colors.length, 3));
    const turns = bulbTurns(bulbs.length, way);
    const bulbSize = radius * 2 * BULB_HALO;
    const emblems = (plan.emblems ?? []).map((cell, side) => {
        const { size: wanted, past, up } = SIGN_DESIGNS[text!.emblem].emblems;
        const most = design.width / 2 + past;
        const fits = Math.min(wanted, largest - 2 * Math.abs(up));
        const space = reach(side === 0 ? -1 : 1, most + fits / 2);
        const size = Math.max(0, Math.min(fits, space - LEAST_ACROSS));
        return {
            cell,
            piece: {
                x: (side === 0 ? -1 : 1) * Math.min(most, space - size / 2),
                y: up,
                width: size,
                height: size,
                out: OUT.emblems,
            },
        };
    });
    /** The empty edge of the picture, for words that are not lit. */
    const nothing: Cell = { x: plan.width - 2, y: plan.height - 2, width: 1, height: 1 };
    // Signs start at different times, so that a room's signs do not all flash together.
    const head = index * 5;
    return {
        pieces: [
            { x: 0, y: 0, width: design.width, height: design.height, out: 0 },
            ...plan.words.map(({ x, y, covers }) => ({ x, y, ...covers, out: OUT.words })),
            ...bulbs.map(([x, y]) => ({ x, y, width: bulbSize, height: bulbSize, out: OUT.bulbs })),
            ...emblems.map(({ piece }) => piece),
        ],
        cellsAt: (step) => {
            const areLit = litWords(Math.floor(step / 2) + head, plan.words.length);
            return [
                plan.face,
                ...plan.words.map(({ cell }, word) => (areLit[word] ? cell : nothing)),
                ...turns.map((turn, bulb) => plan.bulbs[bulb % colors.length][turn === step % 3 ? 1 : 0]),
                ...emblems.map(({ cell }) => cell),
            ];
        },
    };
}

function lowestCommon(a: number, b: number): number {
    return a % b === 0 ? a : a * b;
}

/** Lets the bulbs and words of every sign light up in turn. Players who asked for less motion see them stand still. */
function runLights(kit: FloorKit, signs: readonly LitSign[]): void {
    if (prefersReducedMotion()) {
        return;
    }
    let shown = -1;
    const observer = kit.scene.onBeforeRenderObservable.add(() => {
        const step = Math.floor(performance.now() / BULB_STEP_MS);
        if (step === shown) {
            return;
        }
        shown = step;
        for (const { face, plan, cellsAt } of signs) {
            face.updateVerticesData(VertexBuffer.UVKind, cornersOf(cellsAt(step), plan));
        }
    });
    kit.own({ dispose: () => kit.scene.onBeforeRenderObservable.remove(observer) });
}

/** The corners of parts of the picture: bottom left, bottom right, top right and top left of each. */
function cornersOf(cells: readonly Cell[], picture: PicturePlan): Float32Array {
    const corners = new Float32Array(cells.length * 8);
    cells.forEach(({ x, y, width, height }, index) => {
        const [left, right] = [x / picture.width, (x + width) / picture.width];
        const [low, high] = [1 - (y + height) / picture.height, 1 - y / picture.height];
        corners.set([left, low, right, low, right, high, left, high], index * 8);
    });
    return corners;
}

/** All pieces of a sign in one mesh, so that the browser draws it at once. */
function shapeFace(face: Mesh, pieces: readonly Piece[], corners: Float32Array, scale: number): void {
    const data = new VertexData();
    data.positions = pieces.flatMap(({ x, y, width, height, out }) =>
        [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
        ].flatMap(([right, up]) => [
            toScene((x + (right * width) / 2) * scale),
            toScene((y + (up * height) / 2) * scale),
            toScene(-out),
        ]),
    );
    data.normals = pieces.flatMap(() => [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]);
    data.uvs = corners;
    data.indices = pieces.flatMap((_, piece) => [0, 1, 2, 0, 2, 3].map((vertex) => piece * 4 + vertex));
    data.applyToMesh(face, true);
}
