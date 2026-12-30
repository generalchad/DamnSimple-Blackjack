import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { PointerEventTypes, PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import { Observer } from "@babylonjs/core/Misc/observable";
import type { FloorPoint } from "../../casino/floor/FloorGeometry";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { seenThrough, Seen } from "../../casino/floor/FloorTap";
import { FloorWalker } from "../../casino/floor/FloorWalker";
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

/** Turns keys, taps and drags into walking and looking round. */
export class WalkControls {
    private readonly keys = new WalkKeys();
    private readonly canvas: HTMLCanvasElement;
    private readonly pointerObserver: Observer<PointerInfo>;
    /** The finger or mouse button that is down. Others wait until it lifts. */
    private press: Press | null = null;
    private isEnabled = true;
    private readonly mouse: MouseLook;

    constructor(
        private readonly camera: TargetCamera,
        private readonly eyes: () => { readonly position: FloorPoint; readonly height: number },
        private readonly layout: FloorLayout,
        private readonly walker: FloorWalker,
        /** Hears of a click on what the player looks at, while the mouse turns their head. */
        onUse: (seen: Seen) => void,
    ) {
        const scene = camera.getScene();
        this.canvas = scene.getEngine().getRenderingCanvas()!;
        this.mouse = new MouseLook(this.canvas, {
            onLook: (turn, tilt) => walker.look(turn, tilt),
            onPress: (_, button) => {
                const seen = button === 0 ? this.seenAt(0, 0) : null;
                if (seen !== null) {
                    onUse(seen);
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
        this.walker.step(seconds, this.keys.input);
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
        const seen = this.seenAt(across, up);
        if (seen !== null) {
            this.walker.walkTo(seen.destination);
        }
    };

    /** What the player sees at a point of the view, from -1 at the left and bottom to 1 at the right and top. */
    private seenAt(across: number, up: number): Seen | null {
        const { clientWidth, clientHeight } = this.canvas;
        const eyes = {
            ...this.eyes(),
            heading: this.walker.heading,
            pitch: this.walker.pitch,
            fieldOfView: this.camera.fov,
            aspect: clientWidth / clientHeight,
        };
        return seenThrough(this.layout, eyes, across, up);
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
