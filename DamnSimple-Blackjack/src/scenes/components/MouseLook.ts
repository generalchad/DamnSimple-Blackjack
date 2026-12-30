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
/**
 * A cursor that is free stops at the side of the window. So within this share of the view from a side the head goes on
 * turning, up to this fast in radians a second, except near the top, where the buttons are.
 */
const SIDE = { share: 0.1, fastest: 1.8, below: 0.28 };
/** Lower than this share of the view are the buttons for what the player stands before, so a free cursor turns nothing. */
const BUTTONS_BELOW = 0.8;
/** After a longer pause between two frames, the head does not make up for it. */
const LONGEST_FRAME_MS = 100;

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

/** So many moves in a row that say nothing of use mean that the caught mouse does not work. */
const MOST_EMPTY_MOVES = 12;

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
    /** A caught mouse has turned the view. */
    hasTurned: false,
    /**
     * This browser, or the frame that the game is in, never gives the mouse away, or a caught mouse tells nothing. That
     * happens when a program places the cursor, such as one that shares a mouse between computers.
     */
    isRefused: false,
    /** The game let the mouse go for a dialog or a table, so it may take it back without a click. */
    mayResume: false,
};

/**
 * Turns the player's head with the mouse, without a button held. The browser hands the mouse over only after a click
 * or a walking key in the game. Until then, and in a browser that never does, the head follows the cursor over the
 * view. A player who presses Escape wants the cursor, so the head then stays still until they click.
 */
export class MouseLook {
    private isWanted = false;
    private isAskedByClick = false;
    private turnPerPixel = TURN_PER_PIXEL;
    /** Where the cursor was last over the view while it was free. */
    private cursor: PagePoint | null = null;
    private lastFrameMs = 0;
    private isCursorWanted = false;
    private emptyMoves = 0;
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
        document.documentElement.addEventListener("pointerleave", this.forgetCursor);
        window.addEventListener("blur", this.forgetCursor);
        window.addEventListener("focus", this.onFocus);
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
        this.turnAtSide();
        if (isWanted === this.isWanted) {
            return;
        }
        this.forgetCursor();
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
        this.isCursorWanted = false;
        this.loadSpeed();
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
            this.isCursorWanted = false;
            this.forgetCursor();
            page.hasWorked = true;
        } else if (this.isWanted) {
            // Somebody who lets go of a mouse that never turned anything gets along better with the cursor.
            page.isRefused ||= !page.hasTurned;
            this.isCursorWanted = !page.isRefused;
            this.handlers.onFree();
        } else if (document.pointerLockElement === this.canvas) {
            // It came too late, after a dialog had opened.
            page.mayResume = true;
            document.exitPointerLock();
        }
        this.showDot();
    };

    /** Settings lie over the view, so a new speed always counts from when they close. */
    private loadSpeed(): void {
        this.turnPerPixel = TURN_PER_PIXEL * MouseSpeedSettings[GameStorage.loadMouseSpeedLevel()].scale;
    }

    private readonly forgetCursor = (): void => {
        this.cursor = null;
    };

    /** The browser also frees the mouse when the player goes to another window. That is not the same as Escape. */
    private readonly onFocus = (): void => {
        this.isCursorWanted = false;
    };

    /** Has the head follow a cursor that is free, unless a button is down, which drags the view instead. */
    private follow({ pointerType, buttons, target, clientX, clientY }: PointerEvent): void {
        if (!this.isWanted || this.isCursorWanted || pointerType !== "mouse") {
            return;
        }
        const { top, height } = this.canvas.getBoundingClientRect();
        if (buttons !== 0 || target !== this.canvas || (clientY - top) / height > BUTTONS_BELOW) {
            this.forgetCursor();
            return;
        }
        const from = this.cursor ?? { clientX, clientY };
        this.cursor = { clientX, clientY };
        const [right, down] = [clientX - from.clientX, clientY - from.clientY];
        if (Math.abs(right) < LONGEST_MOVE && Math.abs(down) < LONGEST_MOVE) {
            this.handlers.onLook(right * this.turnPerPixel, down * this.turnPerPixel);
        }
    }

    private turnAtSide(): void {
        const now = performance.now();
        const seconds = Math.min(LONGEST_FRAME_MS, now - this.lastFrameMs) / 1000;
        this.lastFrameMs = now;
        if (this.cursor === null || !this.isWanted || this.isHeld) {
            return;
        }
        const { left, top, width, height } = this.canvas.getBoundingClientRect();
        const across = (this.cursor.clientX - left) / width;
        if ((this.cursor.clientY - top) / height < SIDE.below) {
            return;
        }
        const past = Math.max(0, SIDE.share - Math.min(across, 1 - across)) / SIDE.share;
        if (past > 0) {
            this.handlers.onLook(Math.sign(across - 0.5) * past * SIDE.fastest * seconds, 0);
        }
    }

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
            const farthest = Math.max(Math.abs(movementX), Math.abs(movementY));
            if (farthest > 0 && farthest < LONGEST_MOVE) {
                page.hasTurned = true;
                this.emptyMoves = 0;
                this.handlers.onLook(movementX * this.turnPerPixel, movementY * this.turnPerPixel);
            } else if (++this.emptyMoves >= MOST_EMPTY_MOVES && !page.hasTurned) {
                page.isRefused = true;
                document.exitPointerLock();
            }
        } else {
            this.follow(event);
        }
    };

    public dispose(): void {
        this.want(null);
        document.removeEventListener("pointerlockchange", this.onChange);
        document.removeEventListener("pointerlockerror", this.onRefused);
        window.removeEventListener("pointerdown", this.onDown, true);
        window.removeEventListener("pointerup", this.onUp, true);
        window.removeEventListener("pointermove", this.onMove, true);
        document.documentElement.removeEventListener("pointerleave", this.forgetCursor);
        window.removeEventListener("blur", this.forgetCursor);
        window.removeEventListener("focus", this.onFocus);
    }
}
