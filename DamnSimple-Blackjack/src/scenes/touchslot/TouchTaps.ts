import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PressGesture } from "../../ui/PressGesture";
import { lookThrough } from "../slots/MachineRay";
import { touchedPart } from "./TouchLayout";

export interface TouchTapHandlers {
    onSpin(): void;
    /** @param takesBack Whether the press takes the chip back instead of adding it. */
    onChip(chip: number, takesBack: boolean): void;
    /** A press does something here, so it does not turn the player's head. */
    onTake(): void;
}

/** Lets a player touch the screen of the machine and press its button, with a mouse or a finger. */
export class TouchTaps {
    /** Fingers have no second button, so they take chips back by staying. */
    private readonly finger: PressGesture<number>;
    private readonly stopListening: () => void;

    /** @param machine The node that the machine hangs from, in the middle of its place on the floor. */
    constructor(machine: TransformNode, handlers: TouchTapHandlers) {
        this.finger = new PressGesture<number>(
            (chip) => handlers.onChip(chip, false),
            (chip) => handlers.onChip(chip, true),
        );
        const onPress = (event: PointerEvent): void => {
            const isSecond = event.button === 2;
            const look = event.button === 0 || isSecond ? lookThrough(machine, event) : null;
            const part = look && touchedPart(look.eye, look.way);
            if (part === null) {
                return;
            }
            handlers.onTake();
            if (part.kind === "chip") {
                if (event.pointerType === "touch") {
                    this.finger.down(part.chip, event.clientX, event.clientY);
                } else {
                    handlers.onChip(part.chip, isSecond);
                }
            } else if (!isSecond) {
                handlers.onSpin();
            }
        };
        const onMove = ({ clientX, clientY }: PointerEvent): void => this.finger.move(clientX, clientY);
        const onUp = (): void => this.finger.up();
        const onLost = (): void => this.finger.cancel();
        // The scene passes on only what the panels over it let through.
        const scene = machine.getScene();
        const presses = scene.onPointerObservable.add(
            ({ event }) => onPress(event as PointerEvent),
            PointerEventTypes.POINTERDOWN,
        );
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onLost);
        window.addEventListener("blur", onLost);
        this.stopListening = () => {
            scene.onPointerObservable.remove(presses);
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onLost);
            window.removeEventListener("blur", onLost);
        };
    }

    public dispose(): void {
        this.finger.cancel();
        this.stopListening();
    }
}
