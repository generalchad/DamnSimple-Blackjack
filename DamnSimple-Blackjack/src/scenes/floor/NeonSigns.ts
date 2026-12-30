import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { RoomLook } from "../../casino/floor/CasinoMap";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { DOOR_SIGN, signHeights, signOffset, spaceBeside } from "../../casino/floor/FloorSurfaces";
import { SIGN_BOARD_COLOR } from "../../casino/floor/SignColors";
import { SIGN_STEP_MS, litWords, signWords } from "../../casino/floor/SignWords";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { FloorKit, SurfaceBatch, toScene } from "./FloorKit";
import { BULBS_PER_REPEAT, BULB_ROW_LENGTH } from "./NeonLights";
import { signSpots } from "./RoomShells";
import { ROOM_STYLES } from "./RoomStyles";
import { paintEmblem } from "./SignEmblems";
import { WordPlace, layOutWords, paintWords } from "./SignLettering";

const { width: SIGN_WIDTH, height: SIGN_HEIGHT, depth: SIGN_DEPTH } = DOOR_SIGN;

/** The bulbs that go round a sign's face. All of them together are whole repeats of the row, so that it meets itself. */
const RING = { thickness: 0.13, across: 22, upright: 5 };
const FRAME = { width: SIGN_WIDTH + RING.thickness * 2, height: SIGN_HEIGHT + RING.thickness * 2 };

/** The cut-outs at a sign's ends, larger than the sign is high. */
const EMBLEM = { size: 1.34, across: 1.5, out: 0.1, belowCeiling: 0.12, leastAcross: 0.8 };
/** How much of the sign is left for the words between them. */
const WORD_ROOM = 0.72;

/**
 * A sign's picture: its face with every word unlit, the same with every word lit, and the two cut-outs. The strips
 * between them stay empty, so that a far away sign does not show its neighbour in the picture.
 */
const PICTURE = { size: 1024, face: 270, lit: 278, emblems: 558, emblem: 466 };

/** A part of the picture, in pixels from its top left. */
interface Piece {
    readonly from: number;
    readonly to: number;
    readonly top: number;
    readonly bottom: number;
}

interface LitSign {
    readonly face: Mesh;
    readonly words: readonly WordPlace[];
    /** Signs start at different times, so that a room's signs do not all flash together. */
    readonly head: number;
}

/**
 * Hangs a sign over each side of every doorway, naming the room it leads to in that room's own style, with two large
 * cut-outs past its ends and a ring of bulbs all round it.
 * @param hasDial Whether the elevator's own sign shows where the car is, which is drawn with the car.
 */
export function buildDoorSigns(kit: FloorKit, layout: FloorLayout, bulbs: DynamicTexture, hasDial: boolean): void {
    const bulbRows = new SurfaceBatch();
    const boards = kit.material("signBoard", { color: SIGN_BOARD_COLOR, glow: 0.6 });
    const litSigns: LitSign[] = [];
    bulbs.uScale = 1 / BULB_ROW_LENGTH;
    signSpots(layout).forEach(({ name, look, side: { doorway, facing, path, room } }, index) => {
        const { bottom, top } = signHeights(doorway);
        const middle = (bottom + top) / 2;
        const out = signOffset(path) + SIGN_DEPTH / 2;
        const turn = Math.atan2(facing.x, facing.z);
        const x = doorway.centre.x + facing.x * out;
        const z = doorway.centre.z + facing.z * out;
        const board = kit.place(
            MeshBuilder.CreateBox(
                `signBoard${index}`,
                { width: toScene(FRAME.width), height: toScene(FRAME.height), depth: toScene(SIGN_DEPTH) },
                kit.scene,
            ),
            boards,
        );
        placeFacing(board, x, middle, z, turn);

        const across = { x: facing.z, z: -facing.x };
        const bulbOut = SIGN_DEPTH / 2 + 0.02;
        addBulbRing(bulbRows, (sideways, up) => ({
            x: x + facing.x * bulbOut + across.x * sideways,
            y: middle + up,
            z: z + facing.z * bulbOut + across.z * sideways,
        }));
        if (hasDial && room.id === "entrance") {
            return;
        }

        const picture = paintSign(kit, name, look);
        const face = kit.place(new Mesh(`signFace${index}`, kit.scene), kit.lightMaterial(`sign-${index}`, picture));
        const words = placesOfWords(picture.getContext() as unknown as CanvasRenderingContext2D, name, look);
        const largest = Math.min(EMBLEM.size, (room.height - EMBLEM.belowCeiling - middle) * 2);
        const front = { x: x + facing.x * (SIGN_DEPTH + EMBLEM.out), z: z + facing.z * (SIGN_DEPTH + EMBLEM.out) };
        // Somebody who reads the sign has `across` on their left.
        const [left, right] = [1, -1].map((way) => {
            const most = EMBLEM.across + largest / 2;
            const reach = spaceBeside(room, front, { x: across.x * way, z: across.z * way }, most);
            const size = Math.min(largest, reach - EMBLEM.leastAcross);
            return { size, middle: -way * (reach - size / 2) };
        });
        shapeFace(face, words, [left, right]);
        const faceOut = SIGN_DEPTH / 2 + 0.01;
        // Its front looks along -Z, so it turns to face the player.
        placeFacing(face, x + facing.x * faceOut, middle, z + facing.z * faceOut, turn + Math.PI);
        litSigns.push({ face, words, head: index * 5 });
    });
    kit.surface("signBulbs", bulbRows, kit.material("signBulbs", { texture: bulbs, glow: 1 }));
    flashWords(kit, litSigns);
}

/** Lets the words of each sign light up in turn. Players who asked for less motion see them all lit. */
function flashWords(kit: FloorKit, signs: readonly LitSign[]): void {
    if (prefersReducedMotion()) {
        return;
    }
    let shown = -1;
    const observer = kit.scene.onBeforeRenderObservable.add(() => {
        const step = Math.floor(performance.now() / SIGN_STEP_MS);
        if (step === shown) {
            return;
        }
        shown = step;
        for (const { face, words, head } of signs) {
            face.updateVerticesData(VertexBuffer.UVKind, pictureParts(words, litWords(step + head, words.length)));
        }
    });
    kit.own({ dispose: () => kit.scene.onBeforeRenderObservable.remove(observer) });
}

function addBulbRing(
    rows: SurfaceBatch,
    at: (sideways: number, up: number) => { x: number; y: number; z: number },
): void {
    const [right, high] = [FRAME.width / 2, FRAME.height / 2];
    const { thickness, across, upright } = RING;
    const inner = high - thickness;
    // Each side starts where the last one ended. The bulbs' heads point out of the ring.
    let bulb = 0;
    const addSide = (corners: readonly (readonly [number, number])[], count: number): void => {
        const [from, to] = [bulb, bulb + count].map((each) => (each / BULBS_PER_REPEAT) * BULB_ROW_LENGTH);
        rows.addPicture(
            corners.map(([sideways, up]) => at(sideways, up)),
            { from, to, low: 0, high: 1 },
        );
        bulb += count;
    };
    addSide([corner(-right, inner), corner(right, inner), corner(right, high), corner(-right, high)], across);
    addSide(
        [
            corner(right - thickness, inner),
            corner(right - thickness, -inner),
            corner(right, -inner),
            corner(right, inner),
        ],
        upright,
    );
    addSide([corner(right, -inner), corner(-right, -inner), corner(-right, -high), corner(right, -high)], across);
    addSide(
        [
            corner(thickness - right, -inner),
            corner(thickness - right, inner),
            corner(-right, inner),
            corner(-right, -inner),
        ],
        upright,
    );
}

function corner(sideways: number, up: number): readonly [number, number] {
    return [sideways, up];
}

function placesOfWords(ctx: CanvasRenderingContext2D, name: string, look: RoomLook): readonly WordPlace[] {
    return layOut(ctx, name, look).places;
}

function layOut(ctx: CanvasRenderingContext2D, name: string, look: RoomLook): ReturnType<typeof layOutWords> {
    const letters = ROOM_STYLES[look.style].signLetters(look);
    const { size: width, face: height } = PICTURE;
    return layOutWords(ctx, signWords(name), letters, { width, height, room: width * WORD_ROOM });
}

function paintSign(kit: FloorKit, name: string, look: RoomLook): DynamicTexture {
    const { style, emblem, neon, wall, motif } = look;
    const { paintSignBoard, signLetters } = ROOM_STYLES[style];
    const { size, face, lit, emblems, emblem: emblemSize } = PICTURE;
    return kit.texture(`sign-${[style, emblem, name, neon, wall, motif].join("-")}`, size, size, (ctx) => {
        const words = layOut(ctx, name, look);
        for (const [top, isLit] of [
            [0, false],
            [lit, true],
        ] as const) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, top, size, face);
            ctx.clip();
            ctx.translate(0, top);
            paintSignBoard(ctx, look, size, face);
            paintWords(ctx, words, signLetters(look), { y: face * 0.52, isLit });
            ctx.restore();
        }
        for (const side of [0, 1] as const) {
            ctx.save();
            ctx.translate(side * (size / 2) + (size / 2 - emblemSize) / 2, emblems);
            paintEmblem(ctx, emblem, side, neon, emblemSize);
            ctx.restore();
        }
    });
}

/** Where in the picture each part of a sign is: a column for each word, and then the cut-outs. */
function pictureParts(words: readonly WordPlace[], areLit: readonly boolean[]): number[] {
    const { size, face, lit, emblems, emblem } = PICTURE;
    const side = (size / 2 - emblem) / 2;
    const pieces: Piece[] = [
        ...words.map(({ from, to }, word) => {
            const top = areLit[word] ? lit : 0;
            return { from, to, top, bottom: top + face };
        }),
        ...[side, size / 2 + side].map((from) => ({ from, to: from + emblem, top: emblems, bottom: emblems + emblem })),
    ];
    return pieces.flatMap(({ from, to, top, bottom }) =>
        [from, bottom, to, bottom, to, top, from, top].map((pixels, index) =>
            index % 2 === 0 ? pixels / size : 1 - pixels / size,
        ),
    );
}

/** The sign's parts in one mesh, so that the browser draws it at once. The cut-outs stand out before the rest. */
function shapeFace(
    face: Mesh,
    words: readonly WordPlace[],
    emblems: readonly { readonly size: number; readonly middle: number }[],
): void {
    const positions: number[] = [];
    const add = (left: number, right: number, low: number, high: number, out: number): void => {
        for (const [x, y] of [
            [left, low],
            [right, low],
            [right, high],
            [left, high],
        ]) {
            positions.push(toScene(x), toScene(y), toScene(-out));
        }
    };
    for (const { from, to } of words) {
        const [left, right] = [from, to].map((pixels) => (pixels / PICTURE.size - 0.5) * SIGN_WIDTH);
        add(left, right, -SIGN_HEIGHT / 2, SIGN_HEIGHT / 2, 0);
    }
    for (const { size, middle } of emblems) {
        add(middle - size / 2, middle + size / 2, -size / 2, size / 2, EMBLEM.out);
    }
    const data = new VertexData();
    const parts = positions.length / 12;
    data.positions = positions;
    data.normals = Array.from({ length: parts * 4 }, () => [0, 0, -1]).flat();
    data.uvs = pictureParts(
        words,
        words.map(() => true),
    );
    data.indices = Array.from({ length: parts }, (_, part) =>
        [0, 1, 2, 0, 2, 3].map((vertex) => part * 4 + vertex),
    ).flat();
    data.applyToMesh(face, true);
}

function placeFacing(mesh: Mesh, x: number, y: number, z: number, turn: number): void {
    mesh.position.set(toScene(x), toScene(y), toScene(z));
    mesh.rotation.y = turn;
    mesh.freezeWorldMatrix();
}
