import { WalkInput } from "./FloorWalker";

/** Which key it is, as a browser's key event says it. */
export interface FloorKey {
    /** What it types. */
    readonly key: string;
    /** Where it sits on the keyboard. */
    readonly code: string;
}

/** Letters go by position, so they sit together on every keyboard layout. */
const KEYS: Readonly<Record<string, Partial<WalkInput>>> = {
    KeyW: { forward: 1 },
    ArrowUp: { forward: 1 },
    KeyS: { forward: -1 },
    ArrowDown: { forward: -1 },
    KeyD: { sideways: 1 },
    KeyA: { sideways: -1 },
    ArrowRight: { turn: 1 },
    ArrowLeft: { turn: -1 },
    ShiftLeft: { isRunning: true },
    ShiftRight: { isRunning: true },
};

/** The walking keys a player is holding down. */
export class WalkKeys {
    private readonly held = new Set<string>();

    /** Returns true if it is a walking key. */
    public press({ code }: FloorKey): boolean {
        if (KEYS[code] === undefined) {
            return false;
        }
        this.held.add(code);
        return true;
    }

    public release({ key, code }: FloorKey): void {
        this.held.delete(code);
        // macOS does not report a key let go while Command is down.
        if (key === "Meta") {
            this.releaseAll();
        }
    }

    public releaseAll(): void {
        this.held.clear();
    }

    /** Opposite keys cancel out, and two keys for the same thing count once. */
    public get input(): WalkInput {
        const total = { forward: 0, sideways: 0, turn: 0, isRunning: false };
        for (const code of this.held) {
            const { forward = 0, sideways = 0, turn = 0, isRunning = false } = KEYS[code];
            total.forward += forward;
            total.sideways += sideways;
            total.turn += turn;
            total.isRunning ||= isRunning;
        }
        return {
            forward: Math.sign(total.forward),
            sideways: Math.sign(total.sideways),
            turn: Math.sign(total.turn),
            isRunning: total.isRunning,
        };
    }
}
