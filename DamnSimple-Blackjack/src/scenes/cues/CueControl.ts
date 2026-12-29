import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import type { BoardCommand } from "../../ui/MatchView";
import { pointOnTable } from "../components/FeltPointer";

/** What a board does with the player's hand. Places are in metres from the middle of the table. */
export interface CueHandlers {
    /** Where the piece lies that the player is about to hit, or null while there is none. */
    origin(): FlatVector | null;
    /** Whether a press here picks that piece up. */
    canPickUp(spot: FlatVector): boolean;
    onDrag(spot: FlatVector): void;
    /** Whether a press here means something else, such as a pocket, which then happens. */
    takesPress(spot: FlatVector): boolean;
    onChange(): void;
    onShoot(): void;
}

const FULL_POWER = 100;
/** A bar that is let go this close to its start shoots nothing. */
const SMALLEST_PULL = 0.03;
/** How far one press turns the aim, in radians. */
const FINE_TURN = 0.0022;
const FAST_TURN = 0.02;
const FAST_POWER = 4;

type Hold = "aim" | "piece";

/**
 * Aims and shoots, for every game in which one piece is hit at others: drag on the table to aim, then pull the power
 * bar back and let go. Buttons and keys do the same in small steps.
 */
export class CueControl {
    private wayOfAim: FlatVector = { x: 1, z: 0 };
    private powerShown = 35;
    private isTaken = false;
    private hold: { readonly pointerId: number; readonly kind: Hold } | null = null;
    private readonly stopListening: () => void;

    /** @param felt The node the table hangs from, with its surface at height 0. */
    constructor(
        private readonly felt: TransformNode,
        private readonly handlers: CueHandlers,
    ) {
        const { onPointerObservable } = felt.getScene();
        // The scene passes on only what the panels over it let through.
        const presses = onPointerObservable.add(
            ({ event }) => this.onPress(event as PointerEvent),
            PointerEventTypes.POINTERDOWN,
        );
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.onUp);
        this.stopListening = () => {
            onPointerObservable.remove(presses);
            window.removeEventListener("pointermove", this.onMove);
            window.removeEventListener("pointerup", this.onUp);
            window.removeEventListener("pointercancel", this.onUp);
        };
    }

    /** A unit direction. */
    public get aim(): FlatVector {
        return this.wayOfAim;
    }

    /** From 1 to 100. */
    public get power(): number {
        return Math.max(1, Math.round(this.powerShown));
    }

    public get powerShare(): number {
        return this.powerShown / FULL_POWER;
    }

    public get isOpen(): boolean {
        return this.isTaken;
    }

    /** Gives the table to the player, or takes it away. */
    public setOpen(isOpen: boolean): void {
        this.isTaken = isOpen;
        if (!isOpen) {
            this.hold = null;
        }
    }

    public pointAt(target: FlatVector): void {
        const origin = this.handlers.origin();
        if (origin !== null) {
            this.turnTo({ x: target.x - origin.x, z: target.z - origin.z });
        }
    }

    public turnTo({ x, z }: FlatVector): void {
        const size = Math.hypot(x, z);
        if (size > 1e-4) {
            this.wayOfAim = { x: x / size, z: z / size };
        }
    }

    public setPower(power: number): void {
        this.powerShown = power;
    }

    /** Runs what is about aiming and shooting. False for anything else. */
    public run(command: BoardCommand): boolean {
        switch (command.action) {
            case "move": {
                const { right, up, isFast } = command;
                const turn = right * (isFast ? FAST_TURN : FINE_TURN);
                const { x, z } = this.wayOfAim;
                // Turned to the right as the player sees it, which is clockwise from above.
                this.turnTo({ x: x + z * turn, z: z - x * turn });
                const power = this.powerShown + up * (isFast ? FAST_POWER : 1);
                this.powerShown = Math.min(FULL_POWER, Math.max(1, power));
                return true;
            }
            case "pull":
                this.powerShown = command.power * FULL_POWER;
                return true;
            case "letGo":
                if (this.powerShare > SMALLEST_PULL) {
                    this.handlers.onShoot();
                }
                return true;
            case "act":
                this.handlers.onShoot();
                return true;
            default:
                return false;
        }
    }

    private spotUnder(event: PointerEvent): FlatVector | null {
        const spot = pointOnTable(this.felt, event);
        return spot && { x: spot.x / SCENE_UNITS_PER_METRE, z: spot.z / SCENE_UNITS_PER_METRE };
    }

    private onPress(event: PointerEvent): void {
        const spot = this.isTaken && this.hold === null && event.button === 0 ? this.spotUnder(event) : null;
        if (spot === null) {
            return;
        }
        if (!this.handlers.canPickUp(spot) && this.handlers.takesPress(spot)) {
            this.handlers.onChange();
            return;
        }
        this.hold = { pointerId: event.pointerId, kind: this.handlers.canPickUp(spot) ? "piece" : "aim" };
        this.follow(spot);
    }

    private readonly onMove = (event: PointerEvent): void => {
        if (event.pointerId !== this.hold?.pointerId) {
            return;
        }
        const spot = this.spotUnder(event);
        if (spot !== null) {
            this.follow(spot);
        }
    };

    private follow(spot: FlatVector): void {
        if (this.hold?.kind === "piece") {
            this.handlers.onDrag(spot);
        } else {
            this.pointAt(spot);
        }
        this.handlers.onChange();
    }

    private readonly onUp = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.hold?.pointerId) {
            this.hold = null;
        }
    };

    public dispose(): void {
        this.stopListening();
    }
}
