import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import { WalkKeys } from "../../casino/floor/WalkKeys";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { Prompt } from "../../ui/KeyPrompts";
import type { BoardCommand } from "../../ui/MatchView";
import type { KeyPress } from "../../ui/Shortcuts";
import { PagePoint, pointOnTable } from "../components/FeltPointer";
import { MouseLook } from "../components/MouseLook";
import type { Steps } from "../figures/KeyWalk";

/** A finger or a mouse button on the view. A caught mouse presses in the middle of it. */
export interface ViewPress extends PagePoint {
    readonly button: number;
}

/** What a hand on the screen has hold of. */
export type HandHold =
    /** The player's head, and a tap means something. */
    | "look"
    /** The cue of a player who is down, sideways, and their eyes, up and down. */
    | "aim"
    /** A ball that may be moved. */
    | "ball"
    /** The butt of the cue. */
    | "cue";

export interface HandHandlers {
    /** Says what a press takes hold of, or null for nothing. */
    hold(press: ViewPress): HandHold | null;
    onTap(press: ViewPress): void;
    /** Both in radians. */
    onLook(turn: number, tilt: number): void;
    /** `turn` is in radians, and `rise` a share of the whole way up. */
    onAim(turn: number, rise: number): void;
    onDragBall(at: PagePoint): void;
    onStroke(command: BoardCommand & { readonly action: "grip" | "stroke" | "ungrip" }): void;
}

/** How far a finger can slip, in CSS pixels, and still be tapping. */
const TAP_SLIP = 10;
/** A slow hand turns the cue less than a fast one, so that the last bit of the aim is easy. */
const FINE = { share: 0.3, slowest: 1.5, fastest: 14 };
/** How much of the screen's height a whole pull takes, and how much of it raises the eyes from lowest to highest. */
const WHOLE_PULL = 0.3;
const WHOLE_RISE = 0.55;

interface Press {
    readonly pointerId: number;
    readonly kind: HandHold;
    readonly startX: number;
    readonly startY: number;
    lastX: number;
    lastY: number;
    isDragging: boolean;
}

/** Turns presses, drags and held keys into what a player with a cue does with their hands and feet. */
export class CueHands {
    private readonly keys = new WalkKeys();
    /** Walking with the buttons on the screen. */
    private buttons = { right: 0, up: 0 };
    private press: Press | null = null;
    private readonly canvas: HTMLCanvasElement;
    /** Turns the head of a player on their feet. */
    private readonly mouse: MouseLook;
    /** What a press of the caught mouse has hold of. */
    private caught: HandHold | null = null;
    private readonly stopListening: () => void;

    /** @param surface The node the table hangs from, with its cloth at height 0. */
    constructor(
        private readonly surface: TransformNode,
        private readonly handlers: HandHandlers,
    ) {
        const scene = surface.getScene();
        this.canvas = scene.getEngine().getRenderingCanvas()!;
        this.mouse = new MouseLook(this.canvas, {
            onLook: (turn, tilt) => {
                handlers.onLook(turn, tilt);
                if (this.caught === "ball") {
                    handlers.onDragBall(this.mouse.middle);
                }
            },
            onPress: (point, button) => {
                this.caught ??= handlers.hold({ ...point, button });
            },
            onRelease: (point, button) => {
                const isTap = this.caught === "look" && button === 0;
                this.caught = null;
                if (isTap) {
                    handlers.onTap({ ...point, button });
                }
            },
            onFree: () => {
                this.caught = null;
            },
        });
        // The scene passes on only what the panels over it let through.
        const presses = scene.onPointerObservable.add(
            ({ event }) => this.onPress(event as PointerEvent),
            PointerEventTypes.POINTERDOWN,
        );
        const noMenu = (event: Event): void => event.preventDefault();
        this.canvas.addEventListener("contextmenu", noMenu);
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.onCancel);
        window.addEventListener("keyup", this.onKeyUp);
        window.addEventListener("blur", this.letGo);
        this.stopListening = () => {
            this.mouse.dispose();
            scene.onPointerObservable.remove(presses);
            this.canvas.removeEventListener("contextmenu", noMenu);
            window.removeEventListener("pointermove", this.onMove);
            window.removeEventListener("pointerup", this.onUp);
            window.removeEventListener("pointercancel", this.onCancel);
            window.removeEventListener("keyup", this.onKeyUp);
            window.removeEventListener("blur", this.letGo);
        };
    }

    /** Where the held keys take the player. */
    public get steps(): Steps {
        const held = this.keys.input;
        return { ...held, forward: held.forward || this.buttons.up };
    }

    /** Which way the player circles the table: 1 to the right, -1 to the left, or 0. */
    public get circling(): number {
        return this.buttons.right;
    }

    /** Returns true if it is a walking key. */
    public takesKey(press: KeyPress): boolean {
        const isWalking = this.keys.press(press);
        if (isWalking) {
            this.mouse.takeWithKey();
        }
        return isWalking;
    }

    public walk(right: number, up: number): void {
        this.buttons = { right, up };
    }

    /** Lets the mouse turn the player's head by itself, with these keys on show, or frees it. Called in every frame. */
    public wantMouse(prompts: readonly Prompt[] | null): void {
        this.mouse.want(prompts);
    }

    /** Lets go of every key and finger. */
    public readonly letGo = (): void => {
        this.keys.releaseAll();
        this.buttons = { right: 0, up: 0 };
        this.drop();
    };

    /** Lets go of whatever is held on the screen, so that one drag never does two things. */
    public drop(): void {
        const { press } = this;
        this.press = null;
        if (press?.kind === "cue") {
            this.handlers.onStroke({ action: "ungrip" });
        }
    }

    /**
     * The place under a press, in metres, on a level above or below the cloth. Null when there is none.
     */
    public spotUnder(event: PagePoint, height = 0): FlatVector | null {
        const spot = pointOnTable(this.surface, event, height * SCENE_UNITS_PER_METRE);
        return spot && { x: spot.x / SCENE_UNITS_PER_METRE, z: spot.z / SCENE_UNITS_PER_METRE };
    }

    private onPress(event: PointerEvent): void {
        if (this.press !== null || this.mouse.takes(event)) {
            return;
        }
        const kind = this.handlers.hold(event);
        if (kind === null) {
            return;
        }
        const { pointerId, clientX, clientY } = event;
        this.press = {
            pointerId,
            kind,
            startX: clientX,
            startY: clientY,
            lastX: clientX,
            lastY: clientY,
            isDragging: false,
        };
        if (kind === "cue") {
            const wholePull = this.canvas.clientHeight * WHOLE_PULL;
            this.handlers.onStroke({ action: "grip", y: clientY, wholePull, timeMs: event.timeStamp });
        }
    }

    private readonly onMove = (event: PointerEvent): void => {
        const { press, handlers } = this;
        const { pointerId, clientX, clientY } = event;
        if (press?.pointerId !== pointerId) {
            return;
        }
        if (press.kind === "cue") {
            // Browsers gather quick moves into one event a frame, and the speed of the push is in the single ones.
            const moves = event.getCoalescedEvents?.() ?? [];
            for (const { clientY: y, timeStamp: timeMs } of moves.length > 0 ? moves : [event]) {
                handlers.onStroke({ action: "stroke", y, timeMs });
            }
            return;
        }
        if (press.kind === "ball") {
            handlers.onDragBall(event);
            return;
        }
        press.isDragging ||= Math.hypot(clientX - press.startX, clientY - press.startY) > TAP_SLIP;
        if (!press.isDragging) {
            return;
        }
        const [right, down] = [clientX - press.lastX, clientY - press.lastY];
        press.lastX = clientX;
        press.lastY = clientY;
        const height = Math.max(1, this.canvas.clientHeight);
        const turnPerPixel = (this.surface.getScene().activeCamera?.fov ?? 1) / height;
        // The room follows the finger, so dragging left looks to the right.
        if (press.kind === "look") {
            handlers.onLook(-right * turnPerPixel, -down * turnPerPixel);
        } else {
            const { share, slowest, fastest } = FINE;
            const speed = Math.min(1, Math.max(0, (Math.abs(right) - slowest) / (fastest - slowest)));
            handlers.onAim(-right * turnPerPixel * (share + (1 - share) * speed), down / (height * WHOLE_RISE));
        }
    };

    private readonly onUp = (event: PointerEvent): void => {
        const { press } = this;
        if (press?.pointerId !== event.pointerId) {
            return;
        }
        const isTap = press.kind !== "cue" && press.kind !== "ball" && !press.isDragging;
        this.drop();
        if (isTap && event.button === 0) {
            this.handlers.onTap(event);
        }
    };

    private readonly onCancel = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.press?.pointerId) {
            this.drop();
        }
    };

    private readonly onKeyUp = (event: KeyboardEvent): void => this.keys.release(event);

    public dispose(): void {
        this.stopListening();
    }
}
