import type { CharacterId } from "../../../casino/cast/Cast";
import type { FigureBuild } from "../Skeleton";
import type { Point } from "../Space";
import { addBowTie, addBrowlineGlasses, addCigar, addEarrings } from "./Accessories";
import { REST } from "./CharacterBones";
import { paintPaisley, paintWool } from "./Cloth";
import { FaceLook, paintFace } from "./Face";
import { addHair, HairStyle } from "./HairModel";
import { addHead, HeadShape } from "./HeadModel";
import { ModelData, ModelMesh, PictureArea } from "./ModelMesh";
import { blob, Context, fill, folds, grain, seeded, within } from "./Painting";
import { addSuit, BodyShape, jacketRings, SuitAreas } from "./SuitModel";
import { JacketFront, paintJacketFront } from "./SuitPainting";

export interface CharacterModel {
    readonly data: ModelData;
    /** Where smoke rises from, beside the beginning of the head's bone. */
    readonly smoke: Point | null;
}

export interface Character {
    readonly id: CharacterId;
    /** From the soles to the top of the head, in metres. */
    readonly height: number;
    /** For the hands, which are drawn apart from the rest. */
    readonly skin: string;
    /** How much farther from the middle a broad body holds its arms, in metres. */
    readonly girth: number;
    readonly build: () => CharacterModel;
    readonly paint: (ctx: Context) => void;
}

const area = (x: number, y: number, width: number, height: number): PictureArea => ({ x, y, width, height });
const FACE = area(0, 0, 180, 268);
const SKIN = area(180, 0, 76, 128);
const HAIR = area(0, 512, 300, 128);
const SWATCH = { first: area(256, 216, 16, 16), count: 8 };
const swatch = (index: number): PictureArea => ({ ...SWATCH.first, x: SWATCH.first.x + index * 16 });
const SUIT: SuitAreas = {
    jacket: area(0, 272, 512, 240),
    sleeve: area(256, 0, 128, 136),
    trousers: area(384, 0, 128, 268),
    shoes: area(256, 136, 64, 72),
    collar: area(320, 136, 64, 24),
    cuff: area(320, 168, 32, 32),
    skin: SKIN,
};

function paintSkin(ctx: Context, { skin, shade }: FaceLook, stubble: number): void {
    within(ctx, SKIN, () => {
        fill(ctx, SKIN, skin);
        blob(ctx, SKIN.x + 40, SKIN.y + 128, 70, 40, shade, 0.8);
        // As dark as the face is at its edge.
        blob(ctx, SKIN.x + 80, SKIN.y + 64, 22, 90, shade, 0.4);
        blob(ctx, SKIN.x + 74, SKIN.y + 90, 16, 30, "#3a2c26", stubble * 0.6);
        // The hollow of the ear.
        blob(ctx, SKIN.x + 71, SKIN.y + 112, 6, 11, shade, 0.9);
        grain(ctx, SKIN, 0.09, 3);
    });
}

function paintHair(ctx: Context, colors: readonly string[], base: string, isCurly: boolean): void {
    within(ctx, HAIR, () => {
        fill(ctx, HAIR, base);
        const random = seeded(23);
        for (let lock = 0; lock < (isCurly ? 1500 : 620); lock++) {
            const x = HAIR.x + random() * HAIR.width;
            const y = HAIR.y + random() * HAIR.height;
            ctx.strokeStyle = colors[Math.floor(random() * colors.length)];
            ctx.globalAlpha = 0.35 + random() * 0.45;
            ctx.lineWidth = 1 + random();
            ctx.beginPath();
            if (isCurly) {
                ctx.arc(x, y, 1.5 + random() * 2.5, random() * 7, random() * 7 + 3);
            } else {
                ctx.moveTo(x, y);
                ctx.quadraticCurveTo(
                    x + (random() - 0.5) * 9,
                    y + 14,
                    x + (random() - 0.5) * 14,
                    y + 20 + random() * 26,
                );
            }
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        blob(ctx, HAIR.x + HAIR.width / 2, HAIR.y + HAIR.height, HAIR.width * 0.7, 30, "#000000", 0.45);
        // A gloss where the light meets the top of the head.
        blob(ctx, HAIR.x + HAIR.width / 2, HAIR.y + 44, HAIR.width * 0.3, 20, "#ffffff", 0.13);
    });
}

interface SuitLook {
    readonly paintCloth: (ctx: Context, area: PictureArea, seed: number) => void;
    readonly front: JacketFront;
    readonly collar: string;
    readonly cuff: string;
    readonly shoes: string;
    readonly swatches: readonly string[];
}

function paintSuit(ctx: Context, body: BodyShape, look: SuitLook): void {
    const { jacket, sleeve, trousers, shoes, collar, cuff } = SUIT;
    look.paintCloth(ctx, jacket, 1);
    paintJacketFront(ctx, jacket, jacketRings(body), look.front);
    look.paintCloth(ctx, sleeve, 2);
    look.paintCloth(ctx, trousers, 3);
    for (const [part, count] of [
        [sleeve, 9],
        [trousers, 12],
    ] as const) {
        within(ctx, part, () => folds(ctx, part, count, 0.3, count));
        // Darker where a limb turns away and where its two sides meet.
        for (const edge of [part.x, part.x + part.width]) {
            within(ctx, part, () => blob(ctx, edge, part.y + part.height / 2, 22, part.height * 0.7, "#000000", 0.45));
        }
    }
    within(ctx, shoes, () => {
        fill(ctx, shoes, look.shoes);
        blob(ctx, shoes.x + 32, shoes.y + 12, 16, 12, "#ffffff", 0.4);
        blob(ctx, shoes.x + 32, shoes.y + 40, 9, 20, "#ffffff", 0.16);
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(shoes.x, shoes.y, 5, shoes.height);
        ctx.fillRect(shoes.x + shoes.width - 5, shoes.y, 5, shoes.height);
    });
    fill(ctx, collar, look.collar);
    grain(ctx, collar, 0.1, 4);
    fill(ctx, cuff, look.cuff);
    look.swatches.forEach((color, index) => fill(ctx, swatch(index), color));
}

const JACK_BODY: BodyShape = {
    shoulders: 0.222,
    chest: [0.188, 0.128, 0.122],
    waist: [0.168, 0.124, 0.112],
    hips: [0.174, 0.12, 0.128],
    hem: 0.12,
    upperArm: 0.062,
    lowerArm: 0.05,
    thigh: 0.086,
    shin: 0.06,
    neck: 0.058,
};
const JACK_HEAD: HeadShape = {
    size: 1,
    jaw: 1.16,
    cheeks: 1.09,
    chin: 1.02,
    nose: { length: 1, width: 1.18 },
    brow: 0.004,
    ears: 1,
    lips: 1.25,
};
const JACK_FACE: FaceLook = {
    skin: "#d5a283",
    shade: "#7d4a37",
    light: "#f0cbaa",
    blush: "#c4705a",
    lips: "#b56a5e",
    iris: "#8e999d",
    brows: "#4a3427",
    brow: { thick: 5.4, rise: -1.5 },
    stubble: 0.62,
    moustache: 0.55,
    lines: 0.36,
    makeup: 0,
    eyeshadow: "#000000",
    open: 0.36,
    smirk: 2.6,
};
/** Short at the sides, and swept up and back over the forehead. */
const SWEPT: HairStyle = {
    edge: [
        [0, 0.098],
        [24, 0.1],
        [44, 0.092],
        [62, 0.062],
        [76, 0.03],
        [88, 0.012],
        [104, 0.018],
        [122, -0.02],
        [150, -0.052],
        [180, -0.058],
    ],
    depth: (up, degrees) => {
        const front = Math.max(0, Math.cos((degrees * Math.PI) / 180));
        const top = Math.sin(Math.min(1, up * 1.25) * Math.PI * 0.62);
        // Fuller on one side, where it was combed over from the parting.
        const parting = 1 + 0.35 * Math.sin((degrees * Math.PI) / 180);
        return 0.004 + top * (0.013 + front * 0.021) * parting;
    },
    sweep: 0.008,
};

const DOT_BODY: BodyShape = {
    shoulders: 0.228,
    chest: [0.222, 0.195, 0.14],
    waist: [0.236, 0.208, 0.15],
    hips: [0.25, 0.188, 0.176],
    hem: 0.17,
    upperArm: 0.07,
    lowerArm: 0.057,
    thigh: 0.112,
    shin: 0.07,
    neck: 0.062,
};
const DOT_HEAD: HeadShape = {
    size: 1.02,
    jaw: 1.14,
    cheeks: 1.09,
    chin: 0.97,
    nose: { length: 0.86, width: 1.3 },
    brow: 0.001,
    ears: 0.9,
    lips: 1.6,
};
const DOT_FACE: FaceLook = {
    skin: "#7f4f35",
    shade: "#381c12",
    light: "#b07a54",
    blush: "#9c4a35",
    lips: "#a02c2a",
    iris: "#3f2415",
    brows: "#231815",
    brow: { thick: 3.4, rise: 4 },
    stubble: 0,
    moustache: 0,
    lines: 0.42,
    makeup: 0.9,
    eyeshadow: "#2f9c95",
    open: 0.55,
    smirk: 3.4,
};
/** A round cloud of short curls. */
const CURLS: HairStyle = {
    edge: [
        [0, 0.094],
        [40, 0.086],
        [62, 0.052],
        [80, 0.012],
        [100, -0.01],
        [130, -0.05],
        [180, -0.066],
    ],
    depth: (up, degrees) => {
        const lumps = Math.sin(degrees * 0.21) * Math.sin(up * 9 + degrees * 0.07) * 0.006;
        return 0.015 + Math.sin(Math.min(1, up + 0.12) * Math.PI * 0.6) * 0.036 + lumps;
    },
};

/** Everybody that a player can be. A mannequin has no body of its own to model. */
const CHARACTERS: Readonly<Record<Exclude<CharacterId, "mannequin">, Character>> = {
    "high-roller": {
        id: "high-roller",
        height: 1.8,
        skin: JACK_FACE.skin,
        girth: 0,
        build: () => {
            const mesh = new ModelMesh();
            addSuit(mesh, JACK_BODY, SUIT);
            addHead(mesh, JACK_HEAD, FACE, SKIN);
            addHair(mesh, JACK_HEAD, SWEPT, HAIR);
            addBrowlineGlasses(mesh, JACK_HEAD, { bar: swatch(0), wire: swatch(1) });
            addBowTie(mesh, { ahead: 0.074, height: 0.07, size: 0.044 }, { cloth: swatch(2), tips: swatch(1) });
            return { data: mesh.build(), smoke: null };
        },
        paint: (ctx) => {
            paintFace(ctx, FACE, JACK_FACE);
            paintSkin(ctx, JACK_FACE, JACK_FACE.stubble);
            paintHair(ctx, ["#5d4331", "#3a281d", "#251810", "#75553d"], "#33231a", false);
            paintSuit(ctx, JACK_BODY, {
                paintCloth: (cloth, part, seed) => paintPaisley(cloth, part, part.width > 200 ? 38 : 30, seed),
                front: {
                    shirt: "#121114",
                    lapel: "#17161a",
                    lapelLight: "#4a4850",
                    seam: "#000000",
                    buttons: "#0a0a0c",
                    closes: 0.13,
                    square: "#D9AE55",
                    hasPlacket: true,
                    shade: 0.34,
                },
                collar: "#141317",
                cuff: "#141317",
                shoes: "#0d0c0e",
                swatches: ["#0f0e10", "#D9B25F", "#2c2b33"],
            });
        },
    },
    "pit-boss": {
        id: "pit-boss",
        height: 1.63,
        skin: DOT_FACE.skin,
        girth: 0.06,
        build: () => {
            const mesh = new ModelMesh();
            addSuit(mesh, DOT_BODY, SUIT);
            addHead(mesh, DOT_HEAD, FACE, SKIN);
            addHair(mesh, DOT_HEAD, CURLS, HAIR);
            addEarrings(mesh, DOT_HEAD, swatch(1));
            const smoke = addCigar(mesh, DOT_HEAD, { leaf: swatch(0), band: swatch(2), ember: swatch(3) });
            return { data: mesh.build(), smoke };
        },
        paint: (ctx) => {
            paintFace(ctx, FACE, DOT_FACE);
            paintSkin(ctx, DOT_FACE, 0);
            paintHair(ctx, ["#cfcac2", "#77716c", "#3c3633", "#a19b94"], "#2a2523", true);
            paintSuit(ctx, DOT_BODY, {
                paintCloth: (cloth, part, seed) => paintWool(cloth, part, "#B4552D", seed),
                front: {
                    shirt: "#E9DCC0",
                    lapel: "#A2481F",
                    lapelLight: "#DB8556",
                    seam: "#5A2410",
                    buttons: "#E3B95B",
                    closes: 0.14,
                    square: "#E9DCC0",
                    hasPlacket: false,
                    shade: 0.15,
                },
                collar: "#E9DCC0",
                cuff: "#E9DCC0",
                shoes: "#3b1d12",
                swatches: ["#5b341d", "#E3B95B", "#b3262b", "#ff7a2e"],
            });
        },
    },
};

/** Null for the mannequin. */
export function findCharacter(id: CharacterId): Character | null {
    return id === "mannequin" ? null : CHARACTERS[id];
}

/** How tall the models are before they are fitted to somebody's height. */
const MODEL_HEIGHT = REST.head.y + 0.146;

export function buildOf(character: Character | null): FigureBuild | null {
    return character && { size: character.height / MODEL_HEIGHT, girth: character.girth };
}
