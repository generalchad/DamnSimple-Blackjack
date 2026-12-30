import { MouseSpeedSettings } from "../../Constants";
import { GameStorage } from "../../game/GameStorage";
import { injectStyles } from "../../ui/factories/DialogStyles";
import { KeyPrompts, Prompt } from "../../ui/KeyPrompts";
import { isViewCovered } from "../../ui/ViewCover";
import type { PagePoint } from "./FeltPointer";

/** How far the view turns for each CSS pixel that the mouse moves, in radians. */
const TURN_PER_PIXEL = 0.0021;
/** Some browsers now and then report one move that is far too long. */
const LONGEST_MOVE = 180;

const DOT_CSS = `
    .view-dot {
        position: fixed;
        left: 50%;
        top: 50%;
        width: 6px;
        height: 6px;
        margin: -3px;
        border-radius: 50%;
        background: #FFF6E4;
        box-shadow: 0 0 0 1.5px rgba(10, 8, 6, 0.55);
        opacity: 0.8;
        pointer-events: none;
    }
`;

/** What a player who steers with the mouse does. */
export interface MouseLookHandlers {
    /** Both in radians. To the right and down are positive. */
    onLook(turn: number, tilt: number): void;
    /** A button goes down or up while the middle of the view is on this point of the page. */
    onPress(point: PagePoint, button: number): void;
    onRelease(point: PagePoint, button: number): void;
    /** The mouse is free again, whatever was held. */
    onFree(): void;
}

/** What the browser has let this page do with the mouse. The floor and the tables take turns with it. */
const page = {
    /** It has worked before, so a refusal is only for now. */
    hasWorked: false,
    /** This browser, or the frame that the game is in, never gives the mouse away. */
    isRefused: false,
    /** The game let the mouse go for a dialog or a table, so it may take it back without a click. */
    mayResume: false,
};

/**
 * Turns the player's head with the mouse, without a button held. The browser hands the mouse over only after a click
 * or a walking key in the game, and takes it back when the player presses Escape.
 */
export class MouseLook {
    private isWanted = false;
    private isAskedByClick = false;
    private turnPerPixel = TURN_PER_PIXEL;
    private readonly prompts = new KeyPrompts();
    private readonly dot = document.createElement("div");

    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly handlers: MouseLookHandlers,
    ) {
        injectStyles("view-dot-styles", DOT_CSS);
        this.dot.className = "view-dot";
        this.dot.setAttribute("aria-hidden", "true");
        document.addEventListener("pointerlockchange", this.onChange);
        document.addEventListener("pointerlockerror", this.onRefused);
        // Before the panels over the view, which would take a press where the cursor was when it went away.
        window.addEventListener("pointerdown", this.onDown, true);
        window.addEventListener("pointerup", this.onUp, true);
        window.addEventListener("pointermove", this.onMove, true);
    }

    public get isHeld(): boolean {
        return this.isWanted && document.pointerLockElement === this.canvas;
    }

    /**
     * Called in every frame, with the keys to show while the player is on their feet and the mouse turns their head.
     * Null while they need the cursor.
     */
    public want(prompts: readonly Prompt[] | null): void {
        const isWanted = prompts !== null && !isViewCovered();
        this.prompts.show(isWanted && this.isHeld ? prompts : null);
        if (isWanted === this.isWanted) {
            return;
        }
        if (!isWanted) {
            if (this.isHeld) {
                page.mayResume = true;
                document.exitPointerLock();
            }
            this.isWanted = false;
            this.showDot();
            this.handlers.onFree();
            return;
        }
        this.isWanted = true;
        if (page.mayResume) {
            this.request(false);
        }
    }

    /** Takes the mouse with a press in the view. Returns true if the press was for that, and for nothing else. */
    public takes({ pointerType, button }: PointerEvent): boolean {
        if (!this.isWanted || page.isRefused || pointerType !== "mouse" || button !== 0) {
            return false;
        }
        if (typeof this.canvas.requestPointerLock !== "function") {
            return false;
        }
        this.request(true);
        return true;
    }

    /** Takes the mouse when a player walks off with a key, which a browser accepts as well as a click. */
    public takeWithKey(): void {
        if (this.isWanted && !this.isHeld && !page.isRefused && window.matchMedia("(any-pointer: fine)").matches) {
            this.request(false);
        }
    }

    private request(isClick: boolean): void {
        this.isAskedByClick = isClick;
        // Older browsers return nothing, and only send the event.
        void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => undefined);
    }

    private readonly onRefused = (): void => {
        page.mayResume = false;
        // A browser may turn down a key and still accept a click.
        if (!page.hasWorked && this.isAskedByClick) {
            page.isRefused = true;
        }
    };

    private readonly onChange = (): void => {
        if (this.isHeld) {
            page.mayResume = false;
            // Settings free the mouse, so a new speed always counts from here.
            this.turnPerPixel = TURN_PER_PIXEL * MouseSpeedSettings[GameStorage.loadMouseSpeedLevel()].scale;
            page.hasWorked = true;
        } else if (this.isWanted) {
            this.handlers.onFree();
        } else if (document.pointerLockElement === this.canvas) {
            // It came too late, after a dialog had opened.
            page.mayResume = true;
            document.exitPointerLock();
        }
        this.showDot();
    };

    private showDot(): void {
        if (this.isHeld) {
            document.body.append(this.dot);
        } else {
            this.dot.remove();
        }
    }

    /** The middle of the view, where the player looks. */
    public get middle(): PagePoint {
        const { left, top, width, height } = this.canvas.getBoundingClientRect();
        return { clientX: left + width / 2, clientY: top + height / 2 };
    }

    private readonly onDown = (event: PointerEvent): void => {
        if (this.isHeld) {
            event.stopImmediatePropagation();
            this.handlers.onPress(this.middle, event.button);
        }
    };

    private readonly onUp = (event: PointerEvent): void => {
        if (this.isHeld) {
            event.stopImmediatePropagation();
            this.handlers.onRelease(this.middle, event.button);
        }
    };

    private readonly onMove = (event: PointerEvent): void => {
        if (this.isHeld) {
            event.stopImmediatePropagation();
            const { movementX, movementY } = event;
            if (Math.abs(movementX) < LONGEST_MOVE && Math.abs(movementY) < LONGEST_MOVE) {
                this.handlers.onLook(movementX * this.turnPerPixel, movementY * this.turnPerPixel);
            }
        }
    };

    public dispose(): void {
        this.want(null);
        document.removeEventListener("pointerlockchange", this.onChange);
        document.removeEventListener("pointerlockerror", this.onRefused);
        window.removeEventListener("pointerdown", this.onDown, true);
        window.removeEventListener("pointerup", this.onUp, true);
        window.removeEventListener("pointermove", this.onMove, true);
    }
}
