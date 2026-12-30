import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import { PressGesture } from "../../ui/PressGesture";
import type { PagePoint } from "../components/FeltPointer";
import { CabinetPart, partUnder } from "./CabinetLayout";

export interface CabinetTouchHandlers {
    /** How far down the handle is, from 0 to 1. */
    leverWay(): number;
    /** A hand pulls the handle to here. */
    onPull(way: number): void;
    onLetGo(): void;
    /** Somebody only tapped the handle. */
    onTapHandle(): void;
    /** @param takesBack Whether the press takes the button's chips back instead of adding them. */
    onButton(button: number, takesBack: boolean): void;
    /** A press does something here, so it does not turn the player's head. */
    onTake(): void;
}

interface Hold {
    readonly pointerId: number;
    readonly y: number;
    readonly way: number;
    hasMoved: boolean;
}

/** Pulling the handle all the way down takes this share of the shorter side of the page. */
const FULL_PULL = 0.3;
/** A press that moves less than this, in CSS pixels, is a tap. */
const SLOP = 6;

/** Lets a player push the buttons of a slot machine and pull its handle, with a mouse or a finger. */
export class CabinetTouch {
    private hold: Hold | null = null;
    /** Fingers have no second button, so they take chips back by staying. */
    private readonly finger: PressGesture<number>;
    private readonly stopListening: () => void;

    /** @param cabinet The node that the machine hangs from, in the middle of its cabinet on the floor. */
    constructor(
        private readonly cabinet: TransformNode,
        private readonly handlers: CabinetTouchHandlers,
    ) {
        this.finger = new PressGesture<number>(
            (button) => handlers.onButton(button, false),
            (button) => handlers.onButton(button, true),
        );
        // The scene passes on only what the panels over it let through.
        const scene = cabinet.getScene();
        const presses = scene.onPointerObservable.add(
            ({ event }) => this.onPress(event as PointerEvent),
            PointerEventTypes.POINTERDOWN,
        );
        // On the window, because the hand can move over a panel or off the page.
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.cancel);
        window.addEventListener("blur", this.cancel);
        this.stopListening = () => {
            scene.onPointerObservable.remove(presses);
            window.removeEventListener("pointermove", this.onMove);
            window.removeEventListener("pointerup", this.onUp);
            window.removeEventListener("pointercancel", this.cancel);
            window.removeEventListener("blur", this.cancel);
        };
    }

    private partAt({ clientX, clientY }: PagePoint): CabinetPart | null {
        const scene = this.cabinet.getScene();
        const canvas = scene.getEngine().getInputElementClientRect();
        if (canvas === null) {
            return null;
        }
        const { origin, direction } = scene.createPickingRay(
            clientX - canvas.left,
            clientY - canvas.top,
            Matrix.Identity(),
            scene.activeCamera,
        );
        const toCabinet = Matrix.Invert(this.cabinet.getWorldMatrix());
        const eye = Vector3.TransformCoordinates(origin, toCabinet).scaleInPlace(1 / SCENE_UNITS_PER_METRE);
        const way = Vector3.TransformNormal(direction, toCabinet).normalize();
        return partUnder(eye, way, this.handlers.leverWay());
    }

    private onPress(event: PointerEvent): void {
        const isSecond = event.button === 2;
        if (this.hold !== null || (event.button !== 0 && !isSecond)) {
            return;
        }
        const part = this.partAt(event);
        if (part === null) {
            return;
        }
        this.handlers.onTake();
        if (part.kind === "button") {
            if (event.pointerType === "touch") {
                this.finger.down(part.button, event.clientX, event.clientY);
            } else {
                this.handlers.onButton(part.button, isSecond);
            }
        } else if (!isSecond) {
            const way = this.handlers.leverWay();
            this.hold = { pointerId: event.pointerId, y: event.clientY, way, hasMoved: false };
            this.handlers.onPull(way);
        }
    }

    private readonly onMove = ({ pointerId, clientX, clientY, buttons }: PointerEvent): void => {
        this.finger.move(clientX, clientY);
        const { hold } = this;
        if (pointerId !== hold?.pointerId) {
            return;
        }
        if (buttons === 0) {
            // The button went up where the page could not hear it.
            this.cancel();
            return;
        }
        const down = clientY - hold.y;
        hold.hasMoved ||= Math.abs(down) > SLOP;
        const whole = FULL_PULL * Math.max(1, Math.min(window.innerWidth, window.innerHeight));
        this.handlers.onPull(hold.way + down / whole);
    };

    private readonly onUp = ({ pointerId }: PointerEvent): void => {
        this.finger.up();
        const { hold } = this;
        if (pointerId === hold?.pointerId) {
            this.cancel();
            if (!hold.hasMoved) {
                this.handlers.onTapHandle();
            }
        }
    };

    /** Lets go of whatever the player holds. */
    private readonly cancel = (): void => {
        this.finger.cancel();
        if (this.hold !== null) {
            this.hold = null;
            this.handlers.onLetGo();
        }
    };

    public dispose(): void {
        this.cancel();
        this.stopListening();
    }
}
