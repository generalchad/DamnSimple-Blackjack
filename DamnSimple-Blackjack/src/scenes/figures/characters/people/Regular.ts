import { addCatEyeGlasses, addNecklace } from "../Accessories";
import { paintKnit, paintWool } from "../Cloth";
import { createCharacter } from "../Person";
import { swatch } from "../Wardrobe";

/** She has had the same slot machine since 1968. Do not sit there. */
export const REGULAR = createCharacter({
    id: "regular",
    height: 1.55,
    girth: 0.02,
    body: {
        shoulders: 0.186,
        chest: [0.17, 0.142, 0.13],
        waist: [0.166, 0.134, 0.118],
        hips: [0.184, 0.132, 0.14],
        hem: 0.17,
        upperArm: 0.054,
        lowerArm: 0.044,
        thigh: 0.082,
        shin: 0.054,
        neck: 0.046,
    },
    head: {
        size: 1,
        jaw: 1,
        cheeks: 1.06,
        chin: 0.94,
        nose: { length: 1.05, width: 1.15 },
        brow: 0,
        ears: 1.1,
        lips: 0.8,
    },
    face: {
        skin: "#e6bfa6",
        shade: "#94604e",
        light: "#fbe3cf",
        blush: "#dd8a80",
        lips: "#c4506a",
        iris: "#5d86a5",
        brows: "#a08f84",
        brow: { thick: 2.6, rise: 2 },
        stubble: 0,
        moustache: 0,
        lines: 0.85,
        makeup: 0.6,
        eyeshadow: "#8fa8d8",
        open: 0.5,
        smirk: 2,
    },
    hair: {
        base: "#c9c4cf",
        locks: ["#f4f1f6", "#dcd6e3", "#aaa3b4", "#ffffff"],
        isCurly: true,
        style: {
            edge: [
                [0, 0.088],
                [40, 0.078],
                [60, 0.04],
                [78, 0.004],
                [100, -0.006],
                [130, -0.05],
                [180, -0.06],
            ],
            depth: (up, degrees) => {
                const lumps = Math.sin(degrees * 0.16) * Math.sin(up * 7 + degrees * 0.05) * 0.005;
                return 0.013 + Math.sin(Math.min(1, up + 0.1) * Math.PI * 0.6) * 0.022 + lumps;
            },
        },
    },
    clothes: {
        paintCloth: (ctx, area, seed) => paintKnit(ctx, area, "#8c74b8", seed),
        paintTrousers: (ctx, area, seed) => paintWool(ctx, area, "#5b6070", seed),
        front: {
            shirt: "#f3ede2",
            lapel: "#7a62a6",
            lapelLight: "#b5a2d6",
            seam: "#4c3a70",
            buttons: "#f3ede2",
            closes: 0.2,
            square: null,
            hasPlacket: false,
            shade: 0.16,
        },
        collar: "#f3ede2",
        cuff: "#7a62a6",
        shoes: "#cfc6ba",
        swatches: ["#c4506a", "#f4efe6", "#d9b25f"],
    },
    accessories: (mesh, head, body) => {
        addCatEyeGlasses(mesh, head, swatch(0), swatch(2));
        addNecklace(mesh, body, { top: 0.06, drop: 0.07, thick: 0.01 }, swatch(1));
    },
});
