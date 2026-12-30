import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { PointerEventTypes, PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import { Observer } from "@babylonjs/core/Misc/observable";
import type { FloorPoint } from "../../casino/floor/FloorGeometry";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { destinationOfTap } from "../../casino/floor/FloorTap";
import { FloorWalker } from "../../casino/floor/FloorWalker";
import { FloorKey, WalkKeys } from "../../casino/floor/WalkKeys";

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

    constructor(
        private readonly camera: TargetCamera,
        private readonly eyes: () => { readonly position: FloorPoint; readonly height: number },
        private readonly layout: FloorLayout,
        private readonly walker: FloorWalker,
    ) {
        const scene = camera.getScene();
        this.canvas = scene.getEngine().getRenderingCanvas()!;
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
        this.releaseAll();
    }

    /** Returns true if it is a walking key. */
    public handleKey(key: FloorKey): boolean {
        return this.keys.press(key);
    }

    public step(seconds: number): void {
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

    private onDown({ button, pointerId, clientX, clientY }: PointerEvent): void {
        if (!this.isEnabled || button !== 0 || this.press !== null) {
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
        const eyes = {
            ...this.eyes(),
            heading: this.walker.heading,
            pitch: this.walker.pitch,
            fieldOfView: this.camera.fov,
            aspect: width / height,
        };
        const across = ((clientX - left) / width) * 2 - 1;
        const up = 1 - ((clientY - top) / height) * 2;
        const destination = destinationOfTap(this.layout, eyes, across, up);
        if (destination !== null) {
            this.walker.walkTo(destination);
        }
    };

    public dispose(): void {
        this.camera.getScene().onPointerObservable.remove(this.pointerObserver);
        window.removeEventListener("pointermove", this.onMove);
        window.removeEventListener("pointerup", this.onUp);
        window.removeEventListener("pointercancel", this.onCancel);
        window.removeEventListener("keyup", this.onKeyUp);
        window.removeEventListener("blur", this.releaseAll);
    }
}
