import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { Scene } from "@babylonjs/core/scene";

/** A press that moves less than this, in CSS pixels, is a tap on the table. */
const SLOP = 10;
/** How far a player can turn their head, in radians. Down and right are positive. */
const MOST = { turn: 1.3, up: -0.55, down: 0.75 };
/** How quickly the head turns back once they let go, as a share of the way each second. */
const RETURN = 3.5;

function clamp(value: number, low: number, high: number): number {
    return Math.min(high, Math.max(low, value));
}

/** Lets a seated player look round by dragging. Their eyes go back to the table when they let go. */
export class Glance {
    private press: { readonly id: number; x: number; y: number; isLooking: boolean } | null = null;
    private turned = { turn: 0, tilt: 0 };
    private readonly stopListening: () => void;

    /** @param radiansPerPixel Read at each move. */
    constructor(
        scene: Scene,
        private readonly radiansPerPixel: () => number,
    ) {
        // The scene passes on only what the panels over it let through.
        const presses = scene.onPointerObservable.add(({ event }) => {
            const { pointerId, button, clientX, clientY } = event as PointerEvent;
            if (this.press === null && button === 0) {
                this.press = { id: pointerId, x: clientX, y: clientY, isLooking: false };
            }
        }, PointerEventTypes.POINTERDOWN);
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onEnd);
        window.addEventListener("pointercancel", this.onEnd);
        window.addEventListener("blur", this.letGo);
        this.stopListening = () => {
            scene.onPointerObservable.remove(presses);
            window.removeEventListener("pointermove", this.onMove);
            window.removeEventListener("pointerup", this.onEnd);
            window.removeEventListener("pointercancel", this.onEnd);
            window.removeEventListener("blur", this.letGo);
        };
    }

    /** How far the head is turned to the right and down. */
    public get offset(): { readonly turn: number; readonly tilt: number } {
        return this.turned;
    }

    private readonly onMove = ({ pointerId, clientX, clientY }: PointerEvent): void => {
        const { press } = this;
        if (press === null || pointerId !== press.id) {
            return;
        }
        const [right, down] = [clientX - press.x, clientY - press.y];
        if (!press.isLooking && Math.hypot(right, down) < SLOP) {
            return;
        }
        this.press = { id: pointerId, x: clientX, y: clientY, isLooking: true };
        const scale = this.radiansPerPixel();
        // The table follows the hand, as the floor does.
        this.turned = {
            turn: clamp(this.turned.turn - right * scale, -MOST.turn, MOST.turn),
            tilt: clamp(this.turned.tilt - down * scale, MOST.up, MOST.down),
        };
    };

    private readonly onEnd = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.press?.id) {
            this.letGo();
        }
    };

    /** Ends the press that turns the head. */
    public readonly letGo = (): void => {
        this.press = null;
    };

    public step(seconds: number): void {
        if (this.press === null) {
            const left = Math.exp(-RETURN * seconds);
            this.turned = { turn: this.turned.turn * left, tilt: this.turned.tilt * left };
        }
    }

    public dispose(): void {
        this.stopListening();
    }
}
