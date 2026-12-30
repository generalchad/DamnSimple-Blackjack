import { addBowTie, addBrowlineGlasses } from "../Accessories";
import { paintPaisley } from "../Cloth";
import { createCharacter } from "../Person";
import { swatch } from "../Wardrobe";

/** Black velvet with gold paisley, a black shirt and a bow tie with gold tips. */
export const HIGH_ROLLER = createCharacter({
    id: "high-roller",
    height: 1.8,
    body: {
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
    },
    head: {
        size: 1,
        jaw: 1.16,
        cheeks: 1.09,
        chin: 1.02,
        nose: { length: 1, width: 1.18 },
        brow: 0.004,
        ears: 1,
        lips: 1.25,
    },
    face: {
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
    },
    hair: {
        base: "#33231a",
        locks: ["#5d4331", "#3a281d", "#251810", "#75553d"],
        // Short at the sides, and swept up and back over the forehead.
        style: {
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
        },
    },
    clothes: {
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
    },
    accessories: (mesh, head) => {
        addBrowlineGlasses(mesh, head, { bar: swatch(0), wire: swatch(1) });
        addBowTie(mesh, { ahead: 0.074, height: 0.07, size: 0.044 }, { cloth: swatch(2), tips: swatch(1) });
    },
});
