import { PointerEventTypes, PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { TableSpot } from "../../core/dice/DiceMotion";
import { followHand, HandPoint, readFlick, Toss } from "../../core/dice/Toss";
import { pointOnTable } from "./FeltPointer";

export interface HandGripHandlers {
    /** Whether a press here takes hold. */
    canGrab(spot: TableSpot): boolean;
    onGrab(spot: TableSpot): void;
    /** The hand moved, by this far. */
    onShake(spot: TableSpot, distance: number): void;
    /** The hand flicked away from the player and let go. */
    onThrow(toss: Toss, spot: TableSpot): void;
    /** The hand let go without a flick, or lost its hold. */
    onPutBack(): void;
}

interface Hold {
    readonly pointerId: number;
    readonly spot: TableSpot;
    readonly trail: readonly HandPoint[];
}

/**
 * Lets a player take hold of something on the table, shake it and throw it, with a mouse or a finger: press and
 * hold, move, then flick away and let go. Anything that interrupts the hand puts it back.
 */
export class HandGrip {
    private readonly pressObserver: Observer<PointerInfo>;
    private hold: Hold | null = null;

    /**
     * @param felt The node the table hangs from, with its felt at height 0.
     * @param height How far above the felt the hand is.
     */
    constructor(
        private readonly felt: TransformNode,
        private readonly height: number,
        private readonly handlers: HandGripHandlers,
    ) {
        // The scene passes on only what the panels over it let through.
        this.pressObserver = felt
            .getScene()
            .onPointerObservable.add(({ event }) => this.onPress(event as PointerEvent), PointerEventTypes.POINTERDOWN);
        // On the window, because the hand can move over a panel or off the page.
        window.addEventListener("pointerdown", this.onOtherPress);
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.onLost);
        window.addEventListener("blur", this.cancel);
    }

    private onPress(event: PointerEvent): void {
        const spot = pointOnTable(this.felt, event);
        if (this.hold !== null || event.button !== 0 || spot === null || !this.handlers.canGrab(spot)) {
            return;
        }
        this.hold = { pointerId: event.pointerId, spot, trail: [toHandPoint(spot, event)] };
        this.handlers.onGrab(spot);
    }

    private readonly onOtherPress = ({ pointerId }: PointerEvent): void => {
        if (this.hold !== null && pointerId !== this.hold.pointerId) {
            this.cancel();
        }
    };

    private readonly onMove = (event: PointerEvent): void => {
        const { hold } = this;
        if (event.pointerId !== hold?.pointerId) {
            return;
        }
        if (event.buttons === 0) {
            // The button went up where the page could not hear it.
            this.cancel();
            return;
        }
        let { spot, trail } = hold;
        let distance = 0;
        for (const move of movesIn(event)) {
            const next = pointOnTable(this.felt, move, this.height);
            if (next !== null) {
                distance += Math.hypot(next.x - spot.x, next.z - spot.z);
                spot = next;
                trail = followHand(trail, toHandPoint(next, move));
            }
        }
        this.hold = { ...hold, spot, trail };
        this.handlers.onShake(spot, distance);
    };

    private readonly onUp = ({ pointerId, timeStamp }: PointerEvent): void => {
        const { hold } = this;
        if (pointerId !== hold?.pointerId) {
            return;
        }
        const toss = readFlick(hold.trail, timeStamp);
        if (toss === null) {
            this.cancel();
        } else {
            this.hold = null;
            this.handlers.onThrow(toss, hold.spot);
        }
    };

    private readonly onLost = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.hold?.pointerId) {
            this.cancel();
        }
    };

    /** Puts back what the hand holds, if anything. */
    public readonly cancel = (): void => {
        if (this.hold !== null) {
            this.hold = null;
            this.handlers.onPutBack();
        }
    };

    public dispose(): void {
        this.hold = null;
        this.felt.getScene().onPointerObservable.remove(this.pressObserver);
        window.removeEventListener("pointerdown", this.onOtherPress);
        window.removeEventListener("pointermove", this.onMove);
        window.removeEventListener("pointerup", this.onUp);
        window.removeEventListener("pointercancel", this.onLost);
        window.removeEventListener("blur", this.cancel);
    }
}

/**
 * Every move that an event stands for. Browsers send one a frame, and a whole flick can fit into a frame of a slow
 * device. Only pages served safely can ask for the moves in between.
 */
function movesIn(event: PointerEvent): readonly PointerEvent[] {
    const moves = event.getCoalescedEvents?.() ?? [];
    return moves.length > 0 ? moves : [event];
}

/** The player's right is toward -X, and away from them is toward -Z. */
function toHandPoint({ x, z }: TableSpot, { timeStamp }: PointerEvent): HandPoint {
    return { right: -x, away: -z, timeMs: timeStamp };
}
