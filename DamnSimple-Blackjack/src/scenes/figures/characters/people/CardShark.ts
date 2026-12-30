import { addCigar, addEarrings } from "../Accessories";
import { paintWool } from "../Cloth";
import { createCharacter } from "../Person";
import { swatch } from "../Wardrobe";

/** She has seen every trick at these tables, and smokes through all of them. */
export const CARD_SHARK = createCharacter({
    id: "card-shark",
    height: 1.63,
    girth: 0.06,
    body: {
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
    },
    head: {
        size: 1.02,
        jaw: 1.14,
        cheeks: 1.09,
        chin: 0.97,
        nose: { length: 0.86, width: 1.3 },
        brow: 0.001,
        ears: 0.9,
        lips: 1.6,
    },
    face: {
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
    },
    hair: {
        base: "#2a2523",
        locks: ["#cfcac2", "#77716c", "#3c3633", "#a19b94"],
        isCurly: true,
        // A round cloud of short curls.
        style: {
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
        },
    },
    clothes: {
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
    },
    accessories: (mesh, head) => {
        addEarrings(mesh, head, swatch(1));
        return addCigar(mesh, head, { leaf: swatch(0), band: swatch(2), ember: swatch(3) });
    },
});
