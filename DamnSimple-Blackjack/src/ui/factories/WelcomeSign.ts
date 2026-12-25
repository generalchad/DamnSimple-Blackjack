import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Image } from "@babylonjs/gui/2D/controls/image";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { PLAY_MONEY_NOTICE, UI_WELCOME_SIGN_OFFSET } from "../../Constants";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { Theme } from "../Theme";
import { paintLitSignBulbs, paintWelcomeSign } from "../WelcomeSignArt";
import { Slot, WELCOME_SIGN, discCenters, easeOutCubic, isBulbSetLit, marqueePhase } from "../WelcomeSignLayout";
import { createThemedButton } from "./ThemedControls";

/** Paints at twice the sign's size, so it stays sharp on high-density screens. */
const SUPERSAMPLE = 2;
const LETTER_FONT_SIZE = 44;
/**
 * The most one frame may advance a fade. The first frames after the scene loads can take
 * longer than the whole fade while shaders compile; timed by the clock alone, the sign would
 * appear at full strength and the fade would never be seen.
 */
const MAX_FADE_STEP_MS = 50;

interface Fade {
    from: number;
    to: number;
    elapsedMs: number;
    durationMs: number;
    onDone?: (() => void) | undefined;
}

let artCache: { body: string; bulbLayers: string[] } | null = null;

/**
 * The welcome sign that greets a player before they sit down: a Las Vegas style sign with a
 * chasing marquee border and the Sit Down button set into its face. It fades in when shown and
 * fades out when hidden.
 */
export class WelcomeSign {
    private readonly root: Rectangle;
    private readonly bulbLayers: Image[];
    private readonly sitDownButton: Button;
    private readonly frameObserver: Nullable<Observer<Scene>>;
    private readonly marqueeStartedAt = performance.now();
    private readonly isMarqueeStill = prefersReducedMotion();
    private litPhase = -1;
    private isWanted = false;
    private fade: Fade | null = null;

    constructor(
        private readonly scene: Scene,
        layer: Container,
        onSitDown: () => void,
    ) {
        const art = getArt();
        this.root = new Rectangle("welcomeSign");
        this.root.width = `${WELCOME_SIGN.width}px`;
        this.root.height = `${WELCOME_SIGN.height}px`;
        this.root.thickness = 0;
        this.root.top = UI_WELCOME_SIGN_OFFSET;
        this.root.isVisible = false;
        this.root.alpha = 0;
        layer.addControl(this.root);

        this.root.addControl(createSignImage("welcomeSignBody", art.body));
        this.bulbLayers = art.bulbLayers.map((url, i) => {
            const layer = createSignImage(`welcomeSignBulbs${i}`, url);
            this.root.addControl(layer);
            return layer;
        });

        this.addLettering();

        const { sitDown } = WELCOME_SIGN.slots;
        this.sitDownButton = createThemedButton("sitDownButton", "Sit Down", "sign", `${sitDown.width}px`);
        this.sitDownButton.fontSize = 24;
        this.sitDownButton.cornerRadius = sitDown.height / 2;
        placeInSlot(this.sitDownButton, sitDown);
        this.sitDownButton.onPointerUpObservable.add(() => {
            if (this.isWanted) {
                onSitDown();
            }
        });
        this.root.addControl(this.sitDownButton);

        this.frameObserver = scene.onBeforeRenderObservable.add(() => this.onFrame());
    }

    /** Fades the sign in. Does nothing if it is already showing or on its way in. */
    public show(): void {
        if (this.isWanted) {
            return;
        }
        this.isWanted = true;
        this.sitDownButton.isEnabled = true;
        this.root.isVisible = true;
        this.startFade(1, WELCOME_SIGN.fade.inMs);
    }

    /**
     * Fades the sign out and calls `onHidden` once it has gone. A sign already on its way out
     * keeps the callback it was given first.
     */
    public hide(onHidden?: () => void): void {
        if (!this.isWanted) {
            if (!this.fade) {
                onHidden?.();
            }
            return;
        }
        this.isWanted = false;
        this.sitDownButton.isEnabled = false;
        this.startFade(0, WELCOME_SIGN.fade.outMs, onHidden);
    }

    public dispose(): void {
        this.scene.onBeforeRenderObservable.remove(this.frameObserver);
        this.root.dispose();
    }

    private addLettering(): void {
        const letters = WELCOME_SIGN.welcome.letters;
        const diameter = WELCOME_SIGN.welcome.diameter;
        discCenters().forEach((center, i) => {
            const letter = createSignText(`welcomeLetter${i}`, letters[i], Theme.displayFontFamily, LETTER_FONT_SIZE);
            letter.color = Theme.color.signRed;
            placeInSlot(letter, { center, width: diameter, height: diameter });
            this.root.addControl(letter);
        });

        const { taglineTo, taglineName, title, playMoney } = WELCOME_SIGN.slots;
        const to = createSignText("welcomeTaglineTo", "TO", Theme.displayFontFamily, 22);
        to.color = Theme.color.signBlue;
        placeInSlot(to, taglineTo);
        this.root.addControl(to);

        const name = createSignText("welcomeTaglineName", "Damn Simple", Theme.signFontFamily, 62);
        name.color = Theme.color.signBlue;
        placeInSlot(name, taglineName);
        this.root.addControl(name);

        const heading = createSignText("welcomeTitle", "BLACKJACK", Theme.displayFontFamily, 84);
        heading.color = Theme.color.signRed;
        heading.shadowColor = "rgba(0, 0, 0, 0.18)";
        heading.shadowOffsetY = 3;
        placeInSlot(heading, title);
        this.root.addControl(heading);

        const notice = createSignText("playMoneyNotice", PLAY_MONEY_NOTICE.join("\n"), Theme.fontFamily, 20);
        notice.fontWeight = "600";
        notice.color = Theme.color.signBlue;
        placeInSlot(notice, playMoney);
        this.root.addControl(notice);
    }

    private startFade(to: number, fullDurationMs: number, onDone?: () => void): void {
        const from = this.root.alpha;
        // A fade that reverses midway covers only the distance left, at the same pace.
        this.fade = {
            from,
            to,
            elapsedMs: 0,
            durationMs: fullDurationMs * Math.abs(to - from),
            onDone,
        };
    }

    private onFrame(): void {
        if (!this.root.isVisible) {
            return;
        }
        if (this.fade) {
            this.stepFade(this.fade, Math.min(this.scene.getEngine().getDeltaTime(), MAX_FADE_STEP_MS));
        }
        const elapsedMs = performance.now() - this.marqueeStartedAt;
        const phase = marqueePhase(elapsedMs);
        if (phase !== this.litPhase) {
            this.litPhase = phase;
            this.bulbLayers.forEach((layer, i) => (layer.isVisible = isBulbSetLit(i, elapsedMs, this.isMarqueeStill)));
        }
    }

    private stepFade(fade: Fade, frameMs: number): void {
        fade.elapsedMs += frameMs;
        const progress = fade.durationMs > 0 ? fade.elapsedMs / fade.durationMs : 1;
        const alpha = fade.from + (fade.to - fade.from) * easeOutCubic(progress);
        const settleFrom = WELCOME_SIGN.fade.settleFromScale;
        this.root.alpha = alpha;
        this.root.scaleX = this.root.scaleY = settleFrom + (1 - settleFrom) * alpha;
        if (progress < 1) {
            return;
        }
        this.fade = null;
        if (fade.to === 0) {
            this.root.isVisible = false;
        }
        fade.onDone?.();
    }
}

function getArt(): { body: string; bulbLayers: string[] } {
    if (!artCache) {
        artCache = {
            body: paintToDataUrl(paintWelcomeSign),
            bulbLayers: Array.from({ length: WELCOME_SIGN.marquee.phases }, (_, phase) =>
                paintToDataUrl((ctx) => paintLitSignBulbs(ctx, phase)),
            ),
        };
    }
    return artCache;
}

function paintToDataUrl(paint: (ctx: CanvasRenderingContext2D) => void): string {
    const canvas = document.createElement("canvas");
    canvas.width = WELCOME_SIGN.width * SUPERSAMPLE;
    canvas.height = WELCOME_SIGN.height * SUPERSAMPLE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        return "";
    }
    ctx.scale(SUPERSAMPLE, SUPERSAMPLE);
    paint(ctx);
    return canvas.toDataURL();
}

function createSignImage(name: string, url: string): Image {
    const image = new Image(name, url);
    image.width = `${WELCOME_SIGN.width}px`;
    image.height = `${WELCOME_SIGN.height}px`;
    image.stretch = Image.STRETCH_FILL;
    image.isHitTestVisible = false;
    return image;
}

function createSignText(name: string, text: string, fontFamily: string, fontSize: number): TextBlock {
    const block = new TextBlock(name, text);
    block.fontFamily = fontFamily;
    block.fontSize = fontSize;
    block.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    block.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    block.isHitTestVisible = false;
    return block;
}

/** Positions a control by its slot, measured from the sign's top-left corner. */
function placeInSlot(control: Control, slot: Slot): void {
    control.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    control.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    control.width = `${slot.width}px`;
    control.height = `${slot.height}px`;
    control.left = `${slot.center.x - slot.width / 2}px`;
    control.top = `${slot.center.y - slot.height / 2}px`;
}
