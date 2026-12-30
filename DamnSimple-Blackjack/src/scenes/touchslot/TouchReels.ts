import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { SlotMachine, SlotSymbol } from "../../games/slots/rules/SlotMachines";
import type { SpinResult } from "../../games/slots/rules/SlotSpin";
import { FloorKit, toScene } from "../floor/FloorKit";
import { buildFaces, Face } from "../slots/CabinetShell";
import { paintTouchCell } from "./TouchArt";
import { REELS, touchCell } from "./TouchLayout";
import { planSpin, SpinPlan, touchSymbolAt, touchSymbolsLeft } from "./TouchMotion";

const SHEET_COLUMNS = 4;
/** How much larger a winning symbol gets, and how often in a second. */
const PULSE = { size: 0.13, perSecond: 1.3 };

/** The reels on the touch screen: flat pictures that run behind a window. They all draw in one call. */
export class TouchReels {
    private readonly symbols: readonly SlotSymbol[];
    private readonly sheetRows: number;
    private readonly material: StandardMaterial;
    private readonly mesh: Mesh;
    private readonly positions: Float32Array;
    private readonly uvs: Float32Array;
    private from: readonly number[];
    private to: readonly number[];
    private plan: SpinPlan;

    /** @param z Where the picture stands, in metres. */
    constructor(
        private readonly kit: FloorKit,
        private readonly machine: SlotMachine,
        stops: readonly number[],
        private readonly z: number,
    ) {
        this.symbols = [...new Set(machine.reels.flat())];
        this.sheetRows = Math.ceil(this.symbols.length / SHEET_COLUMNS);
        this.material = kit.material("touchReels", { glow: 1 });
        // One symbol more than there are rows, because one can be half in view at either end.
        const blank: Face = {
            corners: [
                { x: 0, y: 0, z },
                { x: 0, y: 0, z },
                { x: 0, y: 0, z },
                { x: 0, y: 0, z },
            ],
            normal: { x: 0, y: 0, z: -1 },
        };
        const count = machine.reels.length * (machine.rows + 1);
        this.mesh = buildFaces(kit, "touchReels", this.material, Array<Face>(count).fill(blank));
        // Its points move, so where it was built says nothing about whether it is in view.
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.positions = new Float32Array(count * 12);
        this.uvs = new Float32Array(count * 8);
        this.mesh.setVerticesData(VertexBuffer.PositionKind, this.positions, true);
        this.mesh.setVerticesData(VertexBuffer.UVKind, this.uvs, true);
        this.from = stops;
        this.to = stops;
        this.plan = { lands: machine.reels.map(() => 1), isTense: machine.reels.map(() => false), seconds: 1 };
    }

    /** Paints the symbols at a height in pixels, unless that has been done before. */
    public setSymbolSize(pixels: number): void {
        const { rows, reels } = this.machine;
        const width = Math.round((pixels * REELS.width * rows) / (REELS.height * reels.length));
        this.material.diffuseTexture = this.kit.texture(
            `touchSymbols-${pixels}`,
            width * SHEET_COLUMNS,
            pixels * this.sheetRows,
            (ctx) =>
                this.symbols.forEach((symbol, index) => {
                    ctx.save();
                    ctx.translate((index % SHEET_COLUMNS) * width, Math.floor(index / SHEET_COLUMNS) * pixels);
                    ctx.beginPath();
                    ctx.rect(0, 0, width, pixels);
                    ctx.clip();
                    paintTouchCell(ctx, symbol, width, pixels);
                    ctx.restore();
                }),
        );
    }

    /** How long the reels move after they set off, in seconds. */
    public get duration(): number {
        return this.plan.seconds;
    }

    public start(result: SpinResult): void {
        this.from = this.to;
        this.to = result.stops;
        this.plan = planSpin(this.machine, result);
    }

    /** The reel that keeps the player waiting now, or null. */
    public tenseAt(seconds: number): number | null {
        const reel = this.plan.lands.findIndex((lands) => lands > seconds);
        return reel >= 0 && this.plan.isTense[reel] ? reel : null;
    }

    /**
     * Draws the reels some time into the spin.
     * @param winners The places that won, which grow and shrink. Only for reels at rest.
     */
    public draw(seconds: number, winners: ReadonlySet<string> | null, showSeconds: number): void {
        const { reels, rows } = this.machine;
        const [wide, high] = [REELS.width / reels.length, REELS.height / rows];
        const [bottom, top] = [REELS.y - REELS.height / 2, REELS.y + REELS.height / 2];
        const swell = (PULSE.size / 2) * (1 - Math.cos(showSeconds * PULSE.perSecond * 2 * Math.PI));
        let face = 0;
        reels.forEach((strip, reel) => {
            const lands = this.plan.lands[reel];
            const left = touchSymbolsLeft(lands, seconds);
            const first = Math.floor(left);
            for (let place = 0; place <= rows; place++) {
                const symbol = touchSymbolAt(strip, this.from[reel], this.to[reel], lands, first + place);
                const middle = touchCell(reel, place - (left - first), reels.length, rows);
                const grow = winners?.has(`${reel} ${place}`) ? 1 + swell : 1;
                const [halfWide, halfHigh] = [(wide / 2) * grow, (high / 2) * grow];
                this.writeFace(face++, symbol, {
                    left: middle.x - halfWide,
                    right: middle.x + halfWide,
                    low: Math.max(bottom, middle.y - halfHigh),
                    high: Math.max(bottom, Math.min(top, middle.y + halfHigh)),
                    whole: { low: middle.y - halfHigh, height: halfHigh * 2 },
                    // In front of its neighbours.
                    z: this.z - (grow > 1 ? 0.001 : 0),
                });
            }
        });
        this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions);
        this.mesh.updateVerticesData(VertexBuffer.UVKind, this.uvs);
    }

    private writeFace(
        face: number,
        symbol: SlotSymbol,
        at: {
            readonly left: number;
            readonly right: number;
            readonly low: number;
            readonly high: number;
            readonly whole: { readonly low: number; readonly height: number };
            readonly z: number;
        },
    ): void {
        const picture = this.symbols.indexOf(symbol);
        const [column, row] = [picture % SHEET_COLUMNS, Math.floor(picture / SHEET_COLUMNS)];
        const [left, right] = [column / SHEET_COLUMNS, (column + 1) / SHEET_COLUMNS];
        // Cut off at the edges of the window. The canvas has its first row at the top, and a texture at the bottom.
        const up = (y: number): number => {
            const share = Math.min(1, Math.max(0, (y - at.whole.low) / at.whole.height));
            return 1 - (row + 1 - share) / this.sheetRows;
        };
        const [low, high] = [Math.min(at.low, at.high), at.high];
        const corners = [
            [at.left, low, left, up(low)],
            [at.right, low, right, up(low)],
            [at.right, high, right, up(high)],
            [at.left, high, left, up(high)],
        ];
        corners.forEach(([x, y, u, v], corner) => {
            const point = face * 12 + corner * 3;
            this.positions[point] = toScene(x);
            this.positions[point + 1] = toScene(y);
            this.positions[point + 2] = toScene(at.z);
            this.uvs[face * 8 + corner * 2] = u;
            this.uvs[face * 8 + corner * 2 + 1] = v;
        });
    }
}
