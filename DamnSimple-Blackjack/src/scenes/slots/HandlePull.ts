/**
 * The handle on the side of a slot machine. Its way runs from 0, standing up, to 1, all the way down. Pulled far
 * enough it lets the wheels go, once, and a spring takes it back up when the hand leaves it.
 */

/** From here on, the wheels are off. */
const TRIP = 0.82;
/** Hands move the handle at least this fast in ways a second, and at the fastest they do not pull any harder. */
const SPEED = { weak: 1.2, strong: 7 };
/** A pull by itself, for a button or a key: the hand takes it, pulls it down, stays there a moment and lets go. */
const BY_ITSELF = { reach: 0.16, down: 0.3, stay: 0.1, strength: 0.55 };
const SPRING = { stiffness: 210, damping: 11 };

type Hand =
    | { readonly kind: "none" }
    /** Somebody has it in their hand and wants it here. */
    | { readonly kind: "pulling"; readonly wanted: number }
    | { readonly kind: "itself"; readonly seconds: number };

export class HandlePull {
    private at = 0;
    private speed = 0;
    private hand: Hand = { kind: "none" };
    private hasTripped = false;

    /** @param onTrip The wheels are let go, by a pull this strong from 0 to 1. */
    constructor(private readonly onTrip: (strength: number) => void) {}

    /** How far down it is, from 0 to 1. It can go a little past the top when it springs back. */
    public get way(): number {
        return this.at;
    }

    /** Whether a hand is on it. */
    public get isHeld(): boolean {
        return this.hand.kind !== "none";
    }

    /** A hand takes it, or moves it on. */
    public pull(wanted: number): void {
        this.hand = { kind: "pulling", wanted: Math.min(1, Math.max(0, wanted)) };
    }

    public letGo(): void {
        this.hand = { kind: "none" };
    }

    /** Pulls it all the way, as somebody would who is in no hurry. Nothing happens while a hand is on it. */
    public pullByItself(): void {
        if (this.hand.kind === "none") {
            this.hand = { kind: "itself", seconds: 0 };
        }
    }

    public step(seconds: number): void {
        if (seconds <= 0) {
            return;
        }
        const before = this.at;
        const { hand } = this;
        switch (hand.kind) {
            case "none": {
                // Short steps, because the spring is stiff.
                const steps = Math.ceil(seconds * 240);
                const step = seconds / steps;
                for (let index = 0; index < steps; index++) {
                    this.speed += (-SPRING.stiffness * this.at - SPRING.damping * this.speed) * step;
                    this.at += this.speed * step;
                }
                if (Math.abs(this.at) < 0.001 && Math.abs(this.speed) < 0.01) {
                    this.at = this.speed = 0;
                }
                break;
            }
            case "pulling": {
                // It has weight, so it comes after a quick hand.
                this.at += (hand.wanted - this.at) * (1 - Math.exp(-26 * seconds));
                this.speed = (this.at - before) / seconds;
                break;
            }
            case "itself": {
                const now = hand.seconds + seconds;
                const share = Math.min(1, Math.max(0, now - BY_ITSELF.reach) / BY_ITSELF.down);
                this.at = Math.max(this.at, share * share * (3 - 2 * share));
                this.speed = 0;
                const isDone = now >= BY_ITSELF.reach + BY_ITSELF.down + BY_ITSELF.stay;
                this.hand = isDone ? { kind: "none" } : { kind: "itself", seconds: now };
            }
        }
        if (this.at >= TRIP && !this.hasTripped) {
            this.hasTripped = true;
            this.onTrip(hand.kind === "itself" ? BY_ITSELF.strength : strengthOf((this.at - before) / seconds));
        } else if (this.at < TRIP / 2) {
            this.hasTripped = false;
        }
    }
}

function strengthOf(speed: number): number {
    // Hands judge speed by how many times faster it is.
    const share = Math.log(Math.max(speed, 1e-3) / SPEED.weak) / Math.log(SPEED.strong / SPEED.weak);
    return Math.min(1, Math.max(0, share));
}
