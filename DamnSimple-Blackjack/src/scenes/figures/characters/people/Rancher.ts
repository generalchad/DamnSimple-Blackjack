import { addBoloTie, addHat, addMoustache } from "../Accessories";
import { paintDenim } from "../Cloth";
import { createCharacter } from "../Person";
import { paintShirt } from "../SuitPainting";
import { swatch } from "../Wardrobe";

/** Tall, lean and weathered, in denim, with a hat that never comes off. */
export const RANCHER = createCharacter({
    id: "rancher",
    height: 1.92,
    body: {
        shoulders: 0.215,
        chest: [0.174, 0.112, 0.11],
        waist: [0.148, 0.102, 0.1],
        hips: [0.156, 0.104, 0.114],
        hem: 0.05,
        upperArm: 0.054,
        lowerArm: 0.045,
        thigh: 0.076,
        shin: 0.056,
        neck: 0.054,
    },
    head: {
        size: 0.96,
        jaw: 0.98,
        cheeks: 1,
        chin: 1.06,
        nose: { length: 1.25, width: 1.1 },
        brow: 0.006,
        ears: 1.15,
        lips: 0.6,
    },
    face: {
        skin: "#b9805c",
        shade: "#5f3322",
        light: "#dba881",
        blush: "#a8523c",
        lips: "#93584a",
        iris: "#5f7f8c",
        brows: "#a59c91",
        brow: { thick: 6, rise: -2.5 },
        stubble: 0.3,
        moustache: 0,
        lines: 0.8,
        makeup: 0,
        eyeshadow: "#000000",
        open: 0.2,
        smirk: 0,
    },
    hair: {
        base: "#8c857c",
        locks: ["#c9c3b8", "#a39b90", "#716a62"],
        style: {
            edge: [
                [0, 0.108],
                [50, 0.096],
                [70, 0.03],
                [84, -0.004],
                [100, 0.012],
                [130, -0.04],
                [180, -0.062],
            ],
            depth: (up) => 0.004 + Math.sin(Math.min(1, up * 1.6) * Math.PI * 0.6) * 0.006,
        },
    },
    clothes: {
        paintCloth: (ctx, area, seed) => paintDenim(ctx, area, "#4a6a8c", seed),
        paintTrousers: (ctx, area, seed) => paintDenim(ctx, area, "#2d3c55", seed),
        front: (ctx, area, rings) =>
            paintShirt(ctx, area, rings, {
                opening: { color: "#4a6a8c", down: 0.52 },
                collar: "#5a7ca0",
                seam: "#22344a",
                buttons: "#e9e3d2",
                pockets: "#41607f",
                belt: { cloth: "#4a2a17", buckle: "#dcb255" },
            }),
        collar: "#54759a",
        cuff: "#41607f",
        shoes: "#5b3017",
        swatches: ["#c2a06b", "#5a3b22", "#d8d2c6", "#1c1410", "#cfd6d8", "#2f9c95"],
    },
    accessories: (mesh, head) => {
        addHat(mesh, head, { crown: 0.115, brim: 0.075, curl: 0.045 }, { felt: swatch(0), band: swatch(1) });
        addMoustache(mesh, head, swatch(2));
        addBoloTie(mesh, 0.083, { cord: swatch(3), metal: swatch(4), stone: swatch(5) });
    },
});
