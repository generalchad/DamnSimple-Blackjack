import { PointerEventTypes, PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { TableSpot } from "../../core/dice/DiceMotion";
import { followHand, HandPoint, readFlick, Toss } from "../../core/dice/Toss";
import { PagePoint, pointOnTable } from "./FeltPointer";

export interface HandGripHandlers {
    /** Whether a press here takes hold. */
    canGrab(spot: TableSpot): boolean;
    onGrab(spot: TableSpot): void;
    /**
     * The hand moved.
     * @param way How far it is from where it took hold.
     * @param distance How far it went with this move.
     */
    onShake(way: HandWay, distance: number): void;
    /** The hand flicked away from the player and let go. */
    onThrow(toss: Toss): void;
    /** The hand let go without a flick, or lost its hold. */
    onPutBack(): void;
}

/** A way on the screen, in units that suit `readFlick`. */
export type HandWay = Omit<HandPoint, "timeMs">;

interface Hold {
    readonly pointerId: number;
    readonly start: PagePoint;
    readonly last: HandWay;
    readonly trail: readonly HandPoint[];
}

/** The shorter side of the screen is this many units long, whatever its size and wherever the camera looks. */
const SCREEN_UNITS = 6.5;

/**
 * Lets a player take hold of something on the table, shake it and throw it, with a mouse or a finger: press and
 * hold, move, then flick away and let go. Anything that interrupts the hand puts it back. Once it has hold, only
 * the way on the screen counts, so the camera is free to move.
 */
export class HandGrip {
    private readonly pressObserver: Observer<PointerInfo>;
    private hold: Hold | null = null;

    /** @param felt The node the table hangs from, with its felt at height 0. */
    constructor(
        private readonly felt: TransformNode,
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
        const start = { clientX: event.clientX, clientY: event.clientY };
        const last = { right: 0, away: 0 };
        this.hold = { pointerId: event.pointerId, start, last, trail: [{ ...last, timeMs: event.timeStamp }] };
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
        let { last, trail } = hold;
        let distance = 0;
        for (const move of movesIn(event)) {
            const next = wayFrom(hold.start, move);
            distance += Math.hypot(next.right - last.right, next.away - last.away);
            last = next;
            trail = followHand(trail, { ...next, timeMs: move.timeStamp });
        }
        this.hold = { ...hold, last, trail };
        this.handlers.onShake(last, distance);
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
            this.handlers.onThrow(toss);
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

function wayFrom(start: PagePoint, { clientX, clientY }: PagePoint): HandWay {
    const scale = SCREEN_UNITS / Math.max(1, Math.min(window.innerWidth, window.innerHeight));
    return { right: (clientX - start.clientX) * scale, away: (start.clientY - clientY) * scale };
}
