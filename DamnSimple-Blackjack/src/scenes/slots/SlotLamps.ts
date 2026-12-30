import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { FloorKit, paintSoftSpot } from "../floor/FloorKit";
import { FRONT, Lamp, LAMP_RADIUS, LampRow, LAMPS, LIP_FRONT } from "./CabinetLayout";
import { buildFaces } from "./CabinetShell";
import { LampMood, lampLight, STEADY_LIGHT } from "./LampShow";

const PICTURE = 64;
/** The light round a lamp reaches this many times as far as the lamp itself. */
const GLOW = 2.7;

/** The lamps of one machine. */
export interface LampSet {
    readonly lamps: readonly Lamp[];
    /** How far back each row is, in metres. */
    readonly front: Readonly<Record<LampRow, number>>;
    /** Red, green and blue, from 0 to 1. */
    readonly colors: Readonly<Record<LampRow, readonly [number, number, number]>>;
}

/** Those of a mechanical machine. */
const CABINET_LAMPS: LampSet = {
    lamps: LAMPS,
    front: { marquee: FRONT, left: FRONT, right: FRONT, lip: LIP_FRONT },
    colors: {
        marquee: [1, 0.86, 0.55],
        left: [1, 0.42, 0.3],
        right: [1, 0.42, 0.3],
        lip: [0.45, 0.9, 1],
    },
};

/** The light of all the small lamps on a machine. It is one mesh whose colours change, in front of the painted lamps. */
export class SlotLamps {
    private readonly mesh: Mesh;
    private readonly colors: Float32Array;
    private readonly places: readonly number[];
    private seconds = 0;

    constructor(
        kit: FloorKit,
        private readonly set: LampSet = CABINET_LAMPS,
    ) {
        const { lamps, front } = set;
        this.colors = new Float32Array(lamps.length * 16);
        const spot = kit.texture("slotLamp", PICTURE, PICTURE, (ctx) => {
            paintSoftSpot(ctx, PICTURE, "rgba(255, 255, 255, 0.55)");
            const middle = ctx.createRadialGradient(
                PICTURE / 2,
                PICTURE / 2,
                0,
                PICTURE / 2,
                PICTURE / 2,
                PICTURE / GLOW / 2,
            );
            middle.addColorStop(0, "rgba(255, 255, 255, 1)");
            middle.addColorStop(0.7, "rgba(255, 255, 255, 0.85)");
            middle.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.fillStyle = middle;
            ctx.fillRect(0, 0, PICTURE, PICTURE);
        });
        const material = kit.lightMaterial("slotLamps", spot);
        // Light adds to what is behind it, so a lamp that is off leaves no mark.
        material.alphaMode = Constants.ALPHA_ADD;
        const reach = LAMP_RADIUS * GLOW;
        this.mesh = buildFaces(
            kit,
            "slotLamps",
            material,
            lamps.map(({ row, x, y }) => {
                const z = front[row] - 0.004;
                return {
                    corners: [
                        { x: x - reach, y: y - reach, z },
                        { x: x + reach, y: y - reach, z },
                        { x: x + reach, y: y + reach, z },
                        { x: x - reach, y: y + reach, z },
                    ],
                    normal: { x: 0, y: 0, z: -1 },
                };
            }),
        );
        const counts = new Map<LampRow, number>();
        this.places = lamps.map(({ row }) => {
            const place = counts.get(row) ?? 0;
            counts.set(row, place + 1);
            return place;
        });
        this.colors.fill(1);
        this.mesh.setVerticesData(VertexBuffer.ColorKind, this.colors, true);
        this.step(0, "waiting", true);
    }

    /** @param isSteady Whether the player asked for less motion. */
    public step(seconds: number, mood: LampMood, isSteady: boolean): void {
        this.seconds += seconds;
        this.set.lamps.forEach((lamp, index) => {
            const light = isSteady ? STEADY_LIGHT : lampLight(lamp, this.places[index], this.seconds, mood);
            const color = this.set.colors[lamp.row];
            for (let corner = 0; corner < 4; corner++) {
                color.forEach((part, channel) => (this.colors[index * 16 + corner * 4 + channel] = part * light));
            }
        });
        this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.colors);
    }
}
