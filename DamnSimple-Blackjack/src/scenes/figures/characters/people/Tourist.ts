import { addHat, addSunglasses } from "../Accessories";
import { paintPalms, paintWool } from "../Cloth";
import { grain } from "../Painting";
import { createCharacter } from "../Person";
import { paintShirt } from "../SuitPainting";
import { paintBelow, swatch } from "../Wardrobe";

const SUNBURN = "#d98a6c";

/** Two weeks in Las Vegas, and not one of them in the shade. */
export const TOURIST = createCharacter({
    id: "tourist",
    height: 1.7,
    girth: 0.055,
    body: {
        shoulders: 0.222,
        chest: [0.212, 0.17, 0.138],
        waist: [0.226, 0.222, 0.138],
        hips: [0.222, 0.184, 0.146],
        hem: 0.13,
        upperArm: 0.07,
        lowerArm: 0.05,
        thigh: 0.098,
        shin: 0.062,
        neck: 0.066,
    },
    head: {
        size: 1.02,
        jaw: 1.24,
        cheeks: 1.14,
        chin: 0.96,
        nose: { length: 0.95, width: 1.35 },
        brow: 0.002,
        ears: 1.05,
        lips: 1,
    },
    face: {
        skin: SUNBURN,
        shade: "#8a3d2c",
        light: "#f1b493",
        blush: "#d0503c",
        lips: "#b65a50",
        iris: "#4f7a55",
        brows: "#8a5a34",
        brow: { thick: 4.6, rise: 3 },
        stubble: 0.12,
        moustache: 0,
        lines: 0.3,
        makeup: 0,
        eyeshadow: "#000000",
        open: 0.6,
        smirk: 1.4,
    },
    hair: {
        base: "#8a5a34",
        locks: ["#a9713f", "#7a4c2a", "#5f3a20", "#bf8a55"],
        style: {
            edge: [
                [0, 0.1],
                [45, 0.092],
                [64, 0.05],
                [80, 0.008],
                [100, 0.014],
                [130, -0.03],
                [180, -0.05],
            ],
            depth: (up) => 0.005 + Math.sin(Math.min(1, up * 1.5) * Math.PI * 0.6) * 0.008,
        },
    },
    clothes: {
        paintCloth: (ctx, area, seed) => paintPalms(ctx, area, seed),
        paintSleeves: (ctx, area, seed) => {
            paintPalms(ctx, area, seed);
            // The shirt ends above the elbow.
            paintBelow(ctx, area, 0.44, SUNBURN);
        },
        paintTrousers: (ctx, area, seed) => {
            paintWool(ctx, area, "#cdb68c", seed);
            paintBelow(ctx, area, 0.5, SUNBURN);
            paintBelow(ctx, area, 0.86, "#f1efe8");
            grain(ctx, area, 0.08, seed);
        },
        front: (ctx, area, rings) =>
            paintShirt(ctx, area, rings, {
                opening: { color: SUNBURN, down: 0.42 },
                collar: "#1f8d8a",
                seam: "#0f5553",
                buttons: "#f3ead6",
                pockets: null,
                belt: null,
            }),
        collar: SUNBURN,
        cuff: SUNBURN,
        shoes: "#f0ece2",
        swatches: ["#e2cd98", "#d2452f", "#16181b", "#23272c"],
    },
    accessories: (mesh, head) => {
        addHat(mesh, head, { crown: 0.085, brim: 0.05, curl: 0.006 }, { felt: swatch(0), band: swatch(1) });
        addSunglasses(mesh, head, { frame: swatch(2), lens: swatch(3) });
    },
});
