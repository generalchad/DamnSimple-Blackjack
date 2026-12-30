import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { FloorKit, toScene } from "../floor/FloorKit";
import { buildFaces, Face } from "../slots/CabinetShell";
import { paintCoin } from "./TouchArt";
import { SCREEN } from "./TouchLayout";

const MOST = 90;
const PICTURE = 96;
const FALL = 1.5;
const LAUNCH_SECONDS = 1.6;

/** A number from 0 to 1 that looks random and is always the same for a coin. */
function scattered(coin: number, salt: number): number {
    const wave = Math.sin(coin * 91.7 + salt * 47.3) * 24634.6345;
    return wave - Math.floor(wave);
}

/** Coins that fly up across the screen and fall again. They stay on the screen, because they are only pictures. */
export class TouchCoins {
    private readonly mesh: Mesh;
    private readonly positions = new Float32Array(MOST * 12);

    constructor(
        kit: FloorKit,
        private readonly z: number,
    ) {
        const picture = kit.texture("touchCoin", PICTURE, PICTURE, (ctx) => paintCoin(ctx, PICTURE));
        const corner = { x: 0, y: 0, z };
        const face: Face = { corners: [corner, corner, corner, corner], normal: { x: 0, y: 0, z: -1 } };
        this.mesh = buildFaces(kit, "touchCoins", kit.lightMaterial("touchCoins", picture), Array(MOST).fill(face));
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.setVerticesData(VertexBuffer.PositionKind, this.positions, true);
        this.mesh.setEnabled(false);
    }

    /** Draws a shower of coins some time after it began. */
    public draw(count: number, seconds: number): void {
        this.mesh.setEnabled(count > 0);
        if (count === 0) {
            return;
        }
        const [low, high] = [SCREEN.y - SCREEN.height / 2, SCREEN.y + SCREEN.height / 2];
        for (let coin = 0; coin < MOST; coin++) {
            const flown = seconds - scattered(coin, 1) * LAUNCH_SECONDS;
            const reach = 0.014 + 0.012 * scattered(coin, 2);
            const x = (scattered(coin, 3) - 0.5) * 0.2 + (scattered(coin, 4) - 0.5) * 0.5 * Math.max(0, flown);
            const y = low + 0.1 + (0.9 + 0.65 * scattered(coin, 5)) * flown - (FALL / 2) * flown ** 2;
            const isSeen = coin < count && flown > 0 && y - reach > low && y + reach < high;
            const isInside = Math.abs(x) + reach < SCREEN.width / 2;
            const size = isSeen && isInside ? reach : 0;
            // Seen from the side, a coin that turns over is thin.
            const thin = size * Math.abs(Math.cos(flown * (4 + 5 * scattered(coin, 6))));
            [
                [-thin, -size],
                [thin, -size],
                [thin, size],
                [-thin, size],
            ].forEach(([aside, up], corner) => {
                const point = coin * 12 + corner * 3;
                this.positions[point] = toScene(x + aside);
                this.positions[point + 1] = toScene(y + up);
                this.positions[point + 2] = toScene(this.z);
            });
        }
        this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions);
    }
}
