import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "../floor/FloorKit";
import { SLATE } from "./DartPlan";

const PIXELS = { width: 512, height: 366 };
const CHALK = "#E8E6DA";
const DUST = "rgba(232, 230, 218, 0.35)";

/** What every player has left, written in chalk under the board. */
export class ScoreSlate {
    public readonly mesh: Mesh;
    private readonly texture: DynamicTexture;
    private written = "";

    constructor(kit: FloorKit) {
        this.texture = kit.own(new DynamicTexture("dartScores", PIXELS, kit.scene, true));
        this.texture.hasAlpha = true;
        this.mesh = MeshBuilder.CreatePlane(
            "dartScores",
            { width: toScene(SLATE.width), height: toScene(SLATE.top - SLATE.bottom) },
            kit.scene,
        );
        this.mesh.position.set(0, toScene((SLATE.top + SLATE.bottom) / 2), toScene(SLATE.front + 0.002));
        this.mesh.rotation.y = Math.PI;
        kit.place(this.mesh, kit.lightMaterial("dartScores", this.texture));
        this.mesh.setEnabled(false);
    }

    /**
     * @param left What each player has left. Nothing is written before a match.
     * @param player Whose turn it is, or null once the match is over.
     */
    public write(left: readonly number[], player: number | null): void {
        const text = JSON.stringify([left, player]);
        if (text === this.written) {
            return;
        }
        this.written = text;
        this.mesh.setEnabled(left.length > 0);
        // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
        const ctx = this.texture.getContext() as unknown as CanvasRenderingContext2D;
        const { width, height } = PIXELS;
        ctx.clearRect(0, 0, width, height);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineCap = "round";
        const column = width / left.length;
        const size = Math.min(130, column * 0.46);
        left.forEach((points, index) => {
            const middle = column * (index + 0.5);
            ctx.fillStyle = CHALK;
            ctx.font = `${size}px ${Theme.displayFontFamily}`;
            ctx.fillText(String(points), middle, height * 0.5);
            ctx.strokeStyle = index === player ? CHALK : DUST;
            ctx.lineWidth = index === player ? 9 : 3;
            ctx.beginPath();
            ctx.moveTo(middle - size * 0.8, height * 0.5 + size * 0.72);
            ctx.lineTo(middle + size * 0.8, height * 0.5 + size * 0.68);
            ctx.stroke();
        });
        ctx.strokeStyle = DUST;
        ctx.lineWidth = 4;
        for (let line = 1; line < left.length; line++) {
            ctx.beginPath();
            ctx.moveTo(column * line, height * 0.14);
            ctx.lineTo(column * line + 3, height * 0.86);
            ctx.stroke();
        }
        this.texture.update();
    }
}
