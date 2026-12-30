import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { PointerEventTypes, PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import { Observer } from "@babylonjs/core/Misc/observable";
import type { FloorPoint } from "../../casino/floor/FloorGeometry";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { Eyes, Seen, seenThrough } from "../../casino/floor/FloorTap";
import { FloorWalker, WalkInput } from "../../casino/floor/FloorWalker";
import { FloorKey, WalkKeys } from "../../casino/floor/WalkKeys";
import { MouseLook } from "../components/MouseLook";
import type { Prompt } from "../../ui/KeyPrompts";

/** How far a finger can slip, in CSS pixels, and still be tapping. */
const TAP_SLIP = 10;

interface Press {
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
    lastX: number;
    lastY: number;
    isDragging: boolean;
}

const AT_REST: WalkInput = { forward: 0, sideways: 0, turn: 0, isRunning: false };

export interface FloorHandlers {
    /**
     * Hears first of every tap and click, at a point of the view from -1 to 1 each way. Returns true if it was for
     * something that can be touched.
     * @param isExact Whether it was a click in the middle of the view, and not a finger.
     */
    touch(eyes: Eyes, across: number, up: number, isExact: boolean): boolean;
    /** Hears of a click on what the player looks at, while the mouse turns their head. */
    use(seen: Seen): void;
}

/** Turns keys, taps and drags into walking and looking round. */
export class WalkControls {
    private readonly keys = new WalkKeys();
    private readonly canvas: HTMLCanvasElement;
    private readonly pointerObserver: Observer<PointerInfo>;
    /** The finger or mouse button that is down. Others wait until it lifts. */
    private press: Press | null = null;
    private isEnabled = true;
    private isHeldStill = false;
    private readonly mouse: MouseLook;

    constructor(
        private readonly camera: TargetCamera,
        private readonly eyes: () => { readonly position: FloorPoint; readonly height: number },
        private readonly layout: FloorLayout,
        private readonly walker: FloorWalker,
        private readonly handlers: FloorHandlers,
    ) {
        const scene = camera.getScene();
        this.canvas = scene.getEngine().getRenderingCanvas()!;
        this.mouse = new MouseLook(this.canvas, {
            onLook: (turn, tilt) => walker.look(turn, tilt),
            onPress: (_, button) => {
                if (button !== 0 || this.isHeldStill || handlers.touch(this.eyesNow, 0, 0, true)) {
                    return;
                }
                const seen = seenThrough(layout, this.eyesNow, 0, 0);
                if (seen !== null) {
                    handlers.use(seen);
                }
            },
            onRelease: () => undefined,
            onFree: () => undefined,
        });
        // The scene passes on only what the panels over it let through.
        this.pointerObserver = scene.onPointerObservable.add(({ event }) => {
            this.onDown(event as PointerEvent);
        }, PointerEventTypes.POINTERDOWN);
        // On the window, because a drag can carry on and end over a panel.
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.onCancel);
        window.addEventListener("keyup", this.onKeyUp);
        window.addEventListener("blur", this.releaseAll);
    }

    /** Lets go of every key and finger, and takes no more until enabled again. */
    public setEnabled(isEnabled: boolean): void {
        this.isEnabled = isEnabled;
        if (!isEnabled) {
            this.mouse.want(null);
        }
        this.releaseAll();
    }

    /** Whether the player may only look round for now, while the game walks them somewhere. */
    public holdStill(isHeldStill: boolean): void {
        this.isHeldStill = isHeldStill;
    }

    /** Returns true if it is a walking key. */
    public handleKey(key: FloorKey): boolean {
        const isWalking = this.keys.press(key);
        if (isWalking) {
            this.mouse.takeWithKey();
        }
        return isWalking;
    }

    /** @param prompts The keys that do what the buttons on the screen do. */
    public step(seconds: number, prompts: readonly Prompt[]): void {
        this.mouse.want(this.isEnabled ? prompts : null);
        this.walker.step(seconds, this.isHeldStill ? AT_REST : this.keys.input);
    }

    private readonly onKeyUp = (event: KeyboardEvent): void => this.keys.release(event);

    private readonly releaseAll = (): void => {
        this.keys.releaseAll();
        this.press = null;
    };

    private readonly onCancel = ({ pointerId }: PointerEvent): void => {
        if (this.press?.pointerId === pointerId) {
            this.press = null;
        }
    };

    private onDown(event: PointerEvent): void {
        const { button, pointerId, clientX, clientY } = event;
        if (!this.isEnabled || button !== 0 || this.press !== null || this.mouse.takes(event)) {
            return;
        }
        this.press = {
            pointerId,
            startX: clientX,
            startY: clientY,
            lastX: clientX,
            lastY: clientY,
            isDragging: false,
        };
    }

    private readonly onMove = ({ pointerId, clientX, clientY }: PointerEvent): void => {
        const { press } = this;
        if (press?.pointerId !== pointerId) {
            return;
        }
        press.isDragging ||= Math.hypot(clientX - press.startX, clientY - press.startY) > TAP_SLIP;
        if (!press.isDragging) {
            return;
        }
        // The room follows the finger, so dragging left looks to the right.
        const turnPerPixel = this.camera.fov / this.canvas.clientHeight;
        this.walker.look((press.lastX - clientX) * turnPerPixel, (press.lastY - clientY) * turnPerPixel);
        press.lastX = clientX;
        press.lastY = clientY;
    };

    private readonly onUp = ({ pointerId, button, clientX, clientY }: PointerEvent): void => {
        const { press } = this;
        if (press?.pointerId !== pointerId) {
            return;
        }
        // With two mouse buttons down, only the last to lift is reported, so any of them ends the press.
        this.press = null;
        if (press.isDragging || button !== 0) {
            return;
        }
        const { left, top, width, height } = this.canvas.getBoundingClientRect();
        const across = ((clientX - left) / width) * 2 - 1;
        const up = 1 - ((clientY - top) / height) * 2;
        if (this.isHeldStill || this.handlers.touch(this.eyesNow, across, up, false)) {
            return;
        }
        const seen = seenThrough(this.layout, this.eyesNow, across, up);
        if (seen !== null) {
            this.walker.walkTo(seen.destination);
        }
    };

    private get eyesNow(): Eyes {
        const { clientWidth, clientHeight } = this.canvas;
        return {
            ...this.eyes(),
            heading: this.walker.heading,
            pitch: this.walker.pitch,
            fieldOfView: this.camera.fov,
            aspect: clientWidth / clientHeight,
        };
    }

    public dispose(): void {
        this.mouse.dispose();
        this.camera.getScene().onPointerObservable.remove(this.pointerObserver);
        window.removeEventListener("pointermove", this.onMove);
        window.removeEventListener("pointerup", this.onUp);
        window.removeEventListener("pointercancel", this.onCancel);
        window.removeEventListener("keyup", this.onKeyUp);
        window.removeEventListener("blur", this.releaseAll);
    }
}
