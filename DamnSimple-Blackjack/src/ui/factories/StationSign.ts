import type { Button } from "@babylonjs/gui/2D/controls/button";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Image } from "@babylonjs/gui/2D/controls/image";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock, TextWrapping } from "@babylonjs/gui/2D/controls/textBlock";
import { paintBarrier, paintStationSign } from "../StationSignArt";
import { STATION_SIGN } from "../StationSignLayout";
import { COMING_SOON, StationOffer } from "../StationOffer";
import { Theme } from "../Theme";
import { Box } from "../WelcomeSignLayout";
import { ButtonVariant, createThemedButton } from "./ThemedControls";

/** Enough to stay sharp on a 4K screen. */
const SUPERSAMPLE = 2;

interface SignButton {
    readonly name: string;
    readonly label: string;
    /** The key that does the same. */
    readonly keyCap: string;
    readonly variant: ButtonVariant;
    readonly width: number;
    readonly onPress: (() => void) | undefined;
}

/** The marker in front of a station: what it is, and what the player can do there. */
export function createStationSign(offer: StationOffer, scale: number): Container {
    const sign = new Container("stationSign");
    sign.width = `${STATION_SIGN.width * scale}px`;
    sign.height = `${STATION_SIGN.height * scale}px`;
    sign.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    // Only the buttons take taps. The rest belong to the floor behind the sign.
    sign.isHitTestVisible = false;
    const art = createArt("stationSignArt", STATION_SIGN.width, STATION_SIGN.height, paintStationSign);
    sign.addControl(art);

    const name = createWords("stationName", offer.name, STATION_SIGN.nameFontSize * scale);
    name.fontFamily = Theme.displayFontFamily;
    name.color = Theme.color.mustard;
    place(name, STATION_SIGN.name, scale);
    sign.addControl(name);

    const description = createWords("stationDescription", offer.description, STATION_SIGN.textFontSize * scale);
    description.textWrapping = TextWrapping.WordWrap;
    place(description, STATION_SIGN.description, scale);
    sign.addControl(description);

    const buttons: SignButton[] = [
        {
            name: "floorSitDownButton",
            label: offer.actionLabel ?? "Sit Down",
            keyCap: "E",
            variant: "primary",
            width: 150,
            onPress: offer.onSitDown,
        },
        {
            name: "floorJoinOnlineButton",
            label: "Join Open Table",
            keyCap: "Q",
            variant: "neon",
            width: 190,
            onPress: offer.onJoinOnline,
        },
        {
            name: "floorRulesButton",
            label: "Rules",
            keyCap: "F",
            variant: "secondary",
            width: 110,
            onPress: offer.onShowRules,
        },
    ];
    const hasKeys = window.matchMedia("(any-pointer: fine)").matches;
    const controls: { control: Control; width: number }[] = buttons
        .filter(({ onPress }) => onPress !== undefined)
        .map(({ name: id, label, keyCap, variant, width, onPress }) => {
            const button = createThemedButton(id, label, variant, "100%");
            button.fontSize = 17 * scale;
            button.cornerRadius = (STATION_SIGN.buttons.height * scale) / 2;
            button.onPointerUpObservable.add(() => onPress?.());
            if (hasKeys) {
                addKeyCap(button, keyCap, scale);
            }
            return { control: button, width };
        });
    if (offer.onSitDown === undefined) {
        controls.unshift({ control: createBarrier(scale), width: STATION_SIGN.barrier.width });
    }
    addInRow(sign, controls, scale);
    return sign;
}

/** Shows a key at the left end of a button, and moves the words over for it. */
function addKeyCap(button: Button, key: string, scale: number): void {
    const { size, inset } = STATION_SIGN.keyCap;
    const cap = new Rectangle(`${button.name}Key`);
    cap.width = cap.height = `${size * scale}px`;
    cap.left = `${inset * scale}px`;
    cap.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    cap.cornerRadius = 5 * scale;
    cap.thickness = 1.5 * scale;
    cap.color = Theme.color.brass;
    cap.background = Theme.color.surface;
    cap.isHitTestVisible = false;
    const letter = createWords(`${button.name}KeyText`, key, 14 * scale);
    letter.fontFamily = Theme.displayFontFamily;
    cap.addControl(letter);
    button.addControl(cap);
    if (button.textBlock) {
        button.textBlock.paddingLeft = `${(inset + size) * scale}px`;
    }
}

function createBarrier(scale: number): Container {
    const { width, height } = STATION_SIGN.barrier;
    const barrier = new Container("comingSoonBarrier");
    barrier.isHitTestVisible = false;
    barrier.addControl(createArt("comingSoonArt", width, height, paintBarrier));
    const words = createWords("comingSoonText", COMING_SOON.toUpperCase(), 17 * scale);
    words.fontFamily = Theme.displayFontFamily;
    words.color = Theme.color.mustard;
    // The lamps stand above the board.
    words.paddingTop = `${10 * scale}px`;
    barrier.addControl(words);
    return barrier;
}

/** Lays the buttons out along the foot of the plaque, in the middle. */
function addInRow(sign: Container, controls: { control: Control; width: number }[], scale: number): void {
    const { buttons, buttonGap } = STATION_SIGN;
    const total = controls.reduce((sum, { width }) => sum + width, (controls.length - 1) * buttonGap);
    let x = buttons.x + (buttons.width - total) / 2;
    for (const { control, width } of controls) {
        place(control, { x, y: buttons.y, width, height: buttons.height }, scale);
        sign.addControl(control);
        x += width + buttonGap;
    }
}

function place(control: Control, box: Box, scale: number): void {
    control.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    control.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    control.left = `${box.x * scale}px`;
    control.top = `${box.y * scale}px`;
    control.width = `${box.width * scale}px`;
    control.height = `${box.height * scale}px`;
}

function createWords(name: string, text: string, fontSize: number): TextBlock {
    const words = new TextBlock(name, text);
    words.color = Theme.color.text;
    words.fontFamily = Theme.fontFamily;
    words.fontSize = fontSize;
    words.isHitTestVisible = false;
    return words;
}

const artCache = new Map<string, string>();

/** A picture that fills its parent, painted once. */
function createArt(name: string, width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): Image {
    let url = artCache.get(name);
    if (url === undefined) {
        const canvas = document.createElement("canvas");
        canvas.width = width * SUPERSAMPLE;
        canvas.height = height * SUPERSAMPLE;
        const ctx = canvas.getContext("2d")!;
        ctx.scale(SUPERSAMPLE, SUPERSAMPLE);
        paint(ctx);
        url = canvas.toDataURL();
        artCache.set(name, url);
    }
    const image = new Image(name, url);
    image.stretch = Image.STRETCH_FILL;
    image.isHitTestVisible = false;
    return image;
}
