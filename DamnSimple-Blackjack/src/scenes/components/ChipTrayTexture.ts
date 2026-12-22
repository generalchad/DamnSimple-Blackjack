import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Scene } from "@babylonjs/core/scene";
import { CHIP_DIAMETER, CHIP_THICKNESS, CHIP_TRAY_DEPTH, CHIP_TRAY_WIDTH } from "../../Constants";
import { BET_CHIPS, ChipDenomination } from "../../ui/BetChips";
import { Theme } from "../../ui/Theme";
import { createSeededRandom } from "./SeededRandom";

const TEXTURE_WIDTH = 1024;
const TEXTURE_HEIGHT = Math.round(TEXTURE_WIDTH * (CHIP_TRAY_DEPTH / CHIP_TRAY_WIDTH));
const PIXELS_PER_UNIT = TEXTURE_WIDTH / CHIP_TRAY_WIDTH;
const FRAME = 18;
const CHIP_DIAMETER_PX = CHIP_DIAMETER * PIXELS_PER_UNIT;
const CHIP_THICKNESS_PX = CHIP_THICKNESS * PIXELS_PER_UNIT;
const EDGE_INSERTS = 3;
/** Which chips sit in each tube, from one end of the rack to the other; small chips work the middle. */
const TUBE_CHIPS = [500, 100, 25, 5, 5, 25, 100];

/** Paints the dealer's chip rack from above: a walnut frame holding tubes of chips lying on edge. */
export function createChipTrayTexture(scene: Scene, name: string): DynamicTexture {
    const texture = new DynamicTexture(name, { width: TEXTURE_WIDTH, height: TEXTURE_HEIGHT }, scene, true);
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    const random = createSeededRandom(1962);

    paintFrame(ctx);
    const tubeWidth = (TEXTURE_WIDTH - FRAME * 2) / TUBE_CHIPS.length;
    TUBE_CHIPS.forEach((value, index) => {
        const chip = BET_CHIPS.find((denomination) => denomination.value === value) ?? BET_CHIPS[0];
        const left = FRAME + tubeWidth * index;
        const fill = 0.55 + random() * 0.45;
        paintTube(ctx, left, tubeWidth, chip, fill);
    });

    texture.update(false);
    return texture;
}

function paintFrame(ctx: CanvasRenderingContext2D): void {
    const gradient = ctx.createLinearGradient(0, 0, 0, TEXTURE_HEIGHT);
    gradient.addColorStop(0, Theme.color.walnut);
    gradient.addColorStop(1, Theme.color.walnutDark);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, TEXTURE_WIDTH - 6, TEXTURE_HEIGHT - 6);
}

/** One tube: a rounded groove, filled from the player's side with chips seen edge-on. */
function paintTube(
    ctx: CanvasRenderingContext2D,
    left: number,
    width: number,
    chip: ChipDenomination,
    fill: number,
): void {
    const inset = (width - CHIP_DIAMETER_PX) / 2;
    const x = left + Math.max(2, inset);
    const chipWidth = width - Math.max(2, inset) * 2;
    const top = FRAME;
    const bottom = TEXTURE_HEIGHT - FRAME;

    ctx.save();
    ctx.fillStyle = cylinderGradient(ctx, x, chipWidth, Theme.color.walnutDark, "#140A05");
    ctx.fillRect(x, top, chipWidth, bottom - top);

    const filledTop = bottom - (bottom - top) * fill;
    for (let y = bottom - CHIP_THICKNESS_PX; y >= filledTop; y -= CHIP_THICKNESS_PX) {
        paintChipEdge(ctx, x, y, chipWidth, chip);
    }
    ctx.restore();
}

function paintChipEdge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    chip: ChipDenomination,
): void {
    ctx.fillStyle = cylinderGradient(ctx, x, width, chip.face, Theme.color.shadow);
    ctx.fillRect(x, y, width, CHIP_THICKNESS_PX);

    ctx.fillStyle = chip.trim;
    ctx.globalAlpha = 0.9;
    const insertWidth = width / (EDGE_INSERTS * 3);
    for (let insert = 0; insert < EDGE_INSERTS; insert++) {
        const insertX = x + (width * (insert + 0.5)) / EDGE_INSERTS - insertWidth / 2;
        ctx.fillRect(insertX, y + 1, insertWidth, CHIP_THICKNESS_PX - 2);
    }

    ctx.globalAlpha = 0.6;
    ctx.fillStyle = "#000000";
    ctx.fillRect(x, y + CHIP_THICKNESS_PX - 1, width, 1);
    ctx.globalAlpha = 1;
}

/** Light across the middle, dark at both sides: how a round thing looks lit from above. */
function cylinderGradient(
    ctx: CanvasRenderingContext2D,
    x: number,
    width: number,
    colour: string,
    edge: string,
): CanvasGradient {
    const gradient = ctx.createLinearGradient(x, 0, x + width, 0);
    gradient.addColorStop(0, edge);
    gradient.addColorStop(0.18, colour);
    gradient.addColorStop(0.5, colour);
    gradient.addColorStop(0.82, colour);
    gradient.addColorStop(1, edge);
    return gradient;
}
