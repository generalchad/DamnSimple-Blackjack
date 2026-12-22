// src/ui/factories/ChipControl.ts
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Image } from "@babylonjs/gui/2D/controls/image";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { Vector2WithInfo } from "@babylonjs/gui/2D/math2D";
import { ChipDenomination } from "../BetChips";
import { paintChipFace } from "../ChipArt";
import { Theme } from "../Theme";
import { DISABLED_ALPHA } from "./ThemedControls";

/** How long a press must last to take a chip off instead of adding it. */
const LONG_PRESS_MS = 500;
/** The chip is painted at this many pixels across, then scaled down, so it stays sharp at any UI scale. */
const TEXTURE_SIZE = 192;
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
    paintChipFace(ctx, center, center - 2, denomination);
    return canvas.toDataURL();
}
