// src/ui/factories/ChipControl.ts
import { Control, Image, Rectangle, Vector2WithInfo } from "@babylonjs/gui";
import { ChipDenomination } from "../BetChips";
import { paintStarburst } from "../Motifs";
import { Theme } from "../Theme";
import { DISABLED_ALPHA } from "./ThemedControls";

/** How long a press must last to take a chip off instead of adding it. */
const LONG_PRESS_MS = 500;
/** The chip is painted at this many pixels across, then scaled down, so it stays sharp at any UI scale. */
const TEXTURE_SIZE = 192;
const EDGE_INSERTS = 6;
const RIGHT_BUTTON = 2;

export interface ChipHandlers {
    onAdd: () => void;
    onRemove: () => void;
}

/**
 * A casino chip that adds its value on a click or tap and takes it off on a right-click
 * or a long press.
 */
export function createChip(denomination: ChipDenomination, sizePx: number, handlers: ChipHandlers): Rectangle {
    const chip = new Rectangle(`chip${denomination.value}`);
    chip.width = `${sizePx}px`;
    chip.height = `${sizePx}px`;
    chip.thickness = 0;
    chip.hoverCursor = "pointer";
    chip.isPointerBlocker = true;
    chip.shadowColor = Theme.color.shadow;
    chip.shadowBlur = 8;
    chip.shadowOffsetY = 3;

    const face = new Image(`chip${denomination.value}Face`, paintChip(denomination));
    face.stretch = Image.STRETCH_UNIFORM;
    face.isHitTestVisible = false;
    chip.addControl(face);

    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    // A long press removes the chip when the timer fires; the click that follows the release must not add it back.
    let longPressFired = false;
    const cancelPress = (): void => {
        if (pressTimer !== undefined) {
            clearTimeout(pressTimer);
            pressTimer = undefined;
        }
    };

    chip.onPointerDownObservable.add((info: Vector2WithInfo) => {
        longPressFired = false;
        chip.scaleX = chip.scaleY = 0.94;
        if (info.buttonIndex === RIGHT_BUTTON) {
            return;
        }
        cancelPress();
        pressTimer = setTimeout(() => {
            pressTimer = undefined;
            longPressFired = true;
            chip.scaleX = chip.scaleY = 1;
            handlers.onRemove();
        }, LONG_PRESS_MS);
    });
    chip.onPointerUpObservable.add(() => {
        cancelPress();
        chip.scaleX = chip.scaleY = 1;
    });
    chip.onPointerClickObservable.add((info: Vector2WithInfo) => {
        if (longPressFired) {
            return;
        }
        if (info.buttonIndex === RIGHT_BUTTON) {
            handlers.onRemove();
        } else {
            handlers.onAdd();
        }
    });
    chip.onPointerEnterObservable.add(() => {
        chip.scaleX = chip.scaleY = 1.06;
    });
    chip.onPointerOutObservable.add(() => {
        cancelPress();
        chip.scaleX = chip.scaleY = 1;
    });

    return chip;
}

/**
 * Dims a chip that cannot raise the bet. It stays enabled, because a right-click or a
 * long press can still take it off.
 */
export function setChipDimmed(chip: Control, dimmed: boolean): void {
    chip.alpha = dimmed ? DISABLED_ALPHA : 1;
}

/** Paints the chip face on a 2D canvas and returns it as a data URL for a GUI image. */
function paintChip(denomination: ChipDenomination): string {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = TEXTURE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        return "";
    }
    const center = TEXTURE_SIZE / 2;
    const radius = center - 2;

    const circle = (r: number, fill: string): void => {
        ctx.beginPath();
        ctx.arc(center, center, r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
    };

    // Body, with a dark rim so a chip reads against a chip of the same color.
    circle(radius, "rgba(0, 0, 0, 0.45)");
    circle(radius - 3, denomination.face);

    // Edge inserts: evenly spaced blocks of trim around the rim.
    const insertRadius = radius * 0.86;
    const insertSpan = Math.PI / (EDGE_INSERTS * 1.6);
    ctx.strokeStyle = denomination.trim;
    ctx.lineWidth = radius * 0.2;
    for (let i = 0; i < EDGE_INSERTS; i++) {
        const middle = (i / EDGE_INSERTS) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(center, center, insertRadius, middle - insertSpan, middle + insertSpan);
        ctx.stroke();
    }

    // Inlay: a trimmed ring around a slightly lighter center that holds the value.
    circle(radius * 0.66, denomination.trim);
    circle(radius * 0.6, denomination.face);
    circle(radius * 0.6, "rgba(255, 255, 255, 0.1)");

    // Brass inlay ring and Googie sparkles frame the value.
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = radius * 0.03;
    ctx.beginPath();
    ctx.arc(center, center, radius * 0.63, 0, Math.PI * 2);
    ctx.stroke();
    const starRadius = radius * 0.09;
    const starOffset = radius * 0.46;
    paintStarburst(ctx, center, center - starOffset, starRadius, starRadius * 0.4, 4, Theme.color.brass);
    paintStarburst(ctx, center, center + starOffset, starRadius, starRadius * 0.4, 4, Theme.color.brass);

    const text = String(denomination.value);
    ctx.fillStyle = denomination.label;
    ctx.font = `700 ${Math.round(radius * (text.length > 2 ? 0.46 : 0.58))}px ${Theme.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, center, center + radius * 0.03);

    return canvas.toDataURL();
}
