import type { FlatVector } from "../../casino/motion/FlatSurface";
import { CueBody, PLAIN_CUE } from "./CueBody";
import { CuePlayer } from "./CuePlayer";
import { standNear, TableEdge } from "./TableWalk";

/** Where the computer is going to shoot from. */
export interface PlannedShot {
    readonly place: FlatVector;
    readonly ball: FlatVector;
}

/** How far from the table it waits, so that it is not in the way. */
const WAITING_GAP = 1.05;
/** It moves the cue back and forth a few times before it shoots, as people do. */
const FEATHER = { afterSeconds: 0.45, everySeconds: 0.75, pull: 0.45 };
const STILL = { forward: 0, sideways: 0, turn: 0, isRunning: false };

/** Walks the computer's figure to its shot, and out of the way again. */
export class ComputerBody {
    private readonly player: CuePlayer;
    private plan: PlannedShot | null = null;
    private downSeconds = 0;

    constructor(
        private readonly edge: TableEdge,
        place: FlatVector,
        isInstant: () => boolean,
    ) {
        this.player = new CuePlayer(edge, place, isInstant);
    }

    /** Sends the computer to a shot. */
    public goTo(plan: PlannedShot): void {
        this.plan = plan;
        this.downSeconds = 0;
        this.player.walkTo(plan.place, true);
    }

    /** Lets the computer wait for the others to play. */
    public rest(): void {
        if (this.plan !== null) {
            this.plan = null;
            const { x, z } = this.player.place;
            const away = { x: x * 3, z: z * 3 };
            this.player.walkTo(standNear(this.edge, away, WAITING_GAP), true);
        }
    }

    public step(seconds: number): CueBody {
        const { player, plan } = this;
        player.step(seconds, STILL, plan?.ball ?? null);
        if (plan !== null && !player.isWalking && player.posture !== "down") {
            player.leanIn(plan.ball);
        }
        this.downSeconds = player.posture === "down" ? this.downSeconds + seconds : 0;
        return {
            posture: player.posture,
            place: player.place,
            heading: player.heading,
            pull: this.feather(),
            tip: PLAIN_CUE.tip,
            ball: plan?.ball ?? null,
        };
    }

    private feather(): number {
        const since = this.downSeconds - FEATHER.afterSeconds;
        return since <= 0 ? 0 : FEATHER.pull * (0.5 - 0.5 * Math.cos((2 * Math.PI * since) / FEATHER.everySeconds));
    }
}
