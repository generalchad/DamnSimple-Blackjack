import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { SlotMachine, SlotSymbol } from "../../games/slots/rules/SlotMachines";
import { FloorKit, toScene } from "../floor/FloorKit";
import { paintBlurredCell, paintReelCell } from "./CabinetArt";
import { DRUM_RADIUS, REEL_WINDOW, reelOffset, symbolAngle } from "./CabinetLayout";
import { spinDuration, symbolOnTrip, symbolsLeft } from "./ReelMotion";

/** Flat pieces per symbol, which make the drum look round. */
const FACETS = 5;
const SHEET_COLUMNS = 4;
/** How much of its share of the window a reel fills. The rest is the gap between reels. */
const REEL_SHARE = 0.96;
/** A wheel that passes more symbols than this in a second is a blur. */
const BLUR_SPEED = 9;
const MOMENT = 0.004;

interface Reel {
    readonly mesh: Mesh;
    /** The symbol on the top row when the mesh was last written, counted from where the reel lands. */
    top: number | null;
    isBlurred: boolean;
}

/**
 * The turning reels. Each is a piece of a drum with a symbol to spare above and below the window. It turns through a
 * single symbol and then starts over with every picture moved along, so it can run any distance.
 */
export class SlotReels {
    private readonly reels: readonly Reel[];
    private readonly symbols: readonly SlotSymbol[];
    private readonly material: StandardMaterial;
    private readonly sheetRows: number;
    private from: readonly number[];
    private to: readonly number[];
    private strength = 0;

    /** @param axisZ How far behind the middle of the cabinet the drum's axle runs, in metres. */
    constructor(
        private readonly kit: FloorKit,
        private readonly machine: SlotMachine,
        stops: readonly number[],
        axisZ: number,
    ) {
        this.symbols = [...new Set(machine.reels.flat())];
        this.sheetRows = Math.ceil(this.symbols.length / SHEET_COLUMNS);
        this.material = kit.material("slotReels", { glow: 0.85 });
        this.from = stops;
        this.to = stops;
        this.reels = machine.reels.map((_strip, reel) => {
            const mesh = this.buildReel(reel);
            mesh.position.set(toScene(reelOffset(reel, machine.reels.length)), toScene(REEL_WINDOW.y), toScene(axisZ));
            return { mesh, top: null, isBlurred: false };
        });
    }

    public get meshes(): Mesh[] {
        return this.reels.map(({ mesh }) => mesh);
    }

    private buildReel(reel: number): Mesh {
        const { rows, reels } = this.machine;
        const angle = symbolAngle(rows);
        const half = (REEL_WINDOW.width / reels.length / 2) * REEL_SHARE;
        const data = new VertexData();
        const [positions, normals, uvs, indices]: number[][] = [[], [], [], []];
        for (let cell = -1; cell <= rows; cell++) {
            for (let edge = 0; edge <= FACETS; edge++) {
                const up = (rows / 2 - cell - edge / FACETS) * angle;
                const [y, z] = [Math.sin(up), -Math.cos(up)];
                for (const side of [-1, 1]) {
                    positions.push(toScene(side * half), toScene(y * DRUM_RADIUS), toScene(z * DRUM_RADIUS));
                    normals.push(0, y, z);
                    uvs.push(0, 0);
                }
                if (edge < FACETS) {
                    const first = positions.length / 3 - 2;
                    indices.push(first, first + 1, first + 3, first, first + 3, first + 2);
                }
            }
        }
        Object.assign(data, { positions, normals, uvs, indices });
        const mesh = this.kit.place(new Mesh(`slotReel${reel}`, this.kit.scene), this.material);
        data.applyToMesh(mesh, true);
        return mesh;
    }

    /** Paints the symbols at a size in pixels, unless that has been done before. */
    public setSymbolSize(pixels: number): void {
        const { rows, reels } = this.machine;
        const cellHeight = pixels;
        const cellWidth = Math.round((pixels * REEL_WINDOW.width * rows) / (REEL_WINDOW.height * reels.length));
        // The lower half has the same symbols once more, for a wheel at speed.
        const [width, height] = [cellWidth * SHEET_COLUMNS, cellHeight * this.sheetRows * 2];
        const sheet: DynamicTexture = this.kit.texture(`slotSymbols-${pixels}`, width, height, (ctx) => {
            [paintReelCell, paintBlurredCell].forEach((paint, half) =>
                this.symbols.forEach((symbol, index) => {
                    const row = Math.floor(index / SHEET_COLUMNS) + half * this.sheetRows;
                    ctx.save();
                    ctx.translate((index % SHEET_COLUMNS) * cellWidth, row * cellHeight);
                    ctx.beginPath();
                    ctx.rect(0, 0, cellWidth, cellHeight);
                    ctx.clip();
                    paint(ctx, symbol, cellWidth, cellHeight);
                    ctx.restore();
                }),
            );
        });
        this.material.diffuseTexture = sheet;
    }

    /**
     * Sets off from the stops that show now to new ones.
     * @param strength How hard the wheels were kicked, from 0 to 1.
     */
    public start(stops: readonly number[], strength: number): void {
        this.from = this.to;
        this.to = stops;
        this.strength = strength;
        this.reels.forEach((reel) => (reel.top = null));
    }

    /** How long the reels move after they set off, in seconds. */
    public get duration(): number {
        return spinDuration(this.strength);
    }

    /** Turns every reel to where it is some seconds into the spin. After `duration` they are at rest. */
    public turnTo(seconds: number): void {
        const count = this.reels.length;
        const now = Math.min(seconds, this.duration);
        this.reels.forEach((reel, index) => {
            const left = symbolsLeft(index, count, now, this.strength);
            const passed = left - symbolsLeft(index, count, Math.min(now + MOMENT, this.duration), this.strength);
            const isBlurred = passed / MOMENT > BLUR_SPEED;
            const top = Math.floor(left);
            if (top !== reel.top || isBlurred !== reel.isBlurred) {
                reel.top = top;
                reel.isBlurred = isBlurred;
                this.writePictures(index, top, isBlurred);
            }
            reel.mesh.rotation.x = (left - top) * symbolAngle(this.machine.rows);
        });
    }

    private writePictures(index: number, top: number, isBlurred: boolean): void {
        const { machine, sheetRows, strength } = this;
        const rows = sheetRows * 2;
        const trip = { strip: machine.reels[index], from: this.from[index], to: this.to[index] };
        const uvs: number[] = [];
        for (let cell = -1; cell <= machine.rows; cell++) {
            const symbol = symbolOnTrip(trip, index, machine.reels.length, top + cell, strength);
            const picture = this.symbols.indexOf(symbol);
            const column = picture % SHEET_COLUMNS;
            const row = Math.floor(picture / SHEET_COLUMNS) + (isBlurred ? sheetRows : 0);
            for (let edge = 0; edge <= FACETS; edge++) {
                // The canvas has its first row at the top, and a texture has it at the bottom.
                const v = 1 - (row + edge / FACETS) / rows;
                uvs.push(column / SHEET_COLUMNS, v, (column + 1) / SHEET_COLUMNS, v);
            }
        }
        this.reels[index].mesh.updateVerticesData("uv", uvs);
    }
}
