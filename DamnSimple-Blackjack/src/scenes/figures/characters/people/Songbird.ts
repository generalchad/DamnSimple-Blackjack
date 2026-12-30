import { addEarrings, addNecklace } from "../Accessories";
import { paintSequins, paintWool } from "../Cloth";
import { createCharacter } from "../Person";
import { swatch } from "../Wardrobe";

/** Between two sets at the lounge, in emerald sequins. */
export const SONGBIRD = createCharacter({
    id: "songbird",
    height: 1.72,
    body: {
        shoulders: 0.186,
        chest: [0.158, 0.128, 0.104],
        waist: [0.126, 0.094, 0.088],
        hips: [0.166, 0.108, 0.124],
        hem: 0.1,
        upperArm: 0.049,
        lowerArm: 0.041,
        thigh: 0.084,
        shin: 0.055,
        neck: 0.045,
    },
    head: {
        size: 0.95,
        jaw: 0.9,
        cheeks: 1.05,
        chin: 0.95,
        nose: { length: 0.74, width: 0.98 },
        brow: 0,
        ears: 0.85,
        lips: 1.5,
    },
    face: {
        skin: "#dcae88",
        shade: "#87553c",
        light: "#f6d6b4",
        blush: "#cf7663",
        lips: "#b3202c",
        iris: "#3b2417",
        brows: "#1d1514",
        brow: { thick: 3, rise: 3.5 },
        stubble: 0,
        moustache: 0,
        lines: 0,
        makeup: 1,
        eyeshadow: "#1f7a5c",
        open: 0.7,
        smirk: 1.6,
    },
    hair: {
        base: "#120e12",
        locks: ["#2c2530", "#1a151b", "#3d3542", "#0b090c"],
        // A straight bob with a fringe, turned in at the jaw.
        style: {
            edge: [
                [0, 0.062],
                [34, 0.058],
                [48, 0.04],
                [56, -0.03],
                [66, -0.07],
                [180, -0.082],
            ],
            depth: (up, degrees) => {
                const side = Math.min(1, Math.max(0, (Math.abs(degrees) - 40) / 25));
                return 0.007 + Math.sin(Math.min(1, up * 1.1 + 0.2) * Math.PI * 0.55) * (0.013 + side * 0.012);
            },
        },
    },
    clothes: {
        paintCloth: (ctx, area, seed) => paintSequins(ctx, area, "#0f6b4d", seed),
        paintTrousers: (ctx, area, seed) => paintWool(ctx, area, "#15151a", seed),
        front: {
            shirt: "#c7a352",
            lapel: "#0d0d10",
            lapelLight: "#45454f",
            seam: "#05261b",
            buttons: "#e3c15c",
            closes: 0.22,
            square: null,
            hasPlacket: false,
            bare: { color: "#dcae88", above: 0.455 },
            shade: 0.3,
        },
        collar: "#dcae88",
        cuff: "#0d0d10",
        shoes: "#101013",
        swatches: ["#e3c15c", "#f1ece0"],
    },
    accessories: (mesh, head, body) => {
        addEarrings(mesh, head, swatch(0), 0.022);
        addNecklace(mesh, body, { top: 0.07, drop: 0.055, thick: 0.005 }, swatch(0));
    },
});
