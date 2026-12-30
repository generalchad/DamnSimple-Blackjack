import { LivingBody } from "../figures/LivingBody";
import { Mannequins } from "../figures/Mannequins";
import type { Point } from "../figures/Space";
import type { FloorKit } from "../floor/FloorKit";
import { createStationLight } from "../floor/StationLight";
import { PlayingHands, poseAtMachine } from "./SlotPose";

/** The body of the player at a slot machine, as they see it themselves. */
export class SlotPlayer {
    /** Where their eyes are when they sit still, in metres. */
    public readonly eyes: Point;
    private readonly body: LivingBody;
    private readonly mannequins: Mannequins;

    /** @param kit A kit whose root stands on the floor in the middle of the machine's place. */
    constructor(
        kit: FloorKit,
        private readonly hands: PlayingHands,
        isInstant: () => boolean,
    ) {
        this.body = new LivingBody(isInstant, 0);
        this.eyes = poseAtMachine(hands).eyes;
        this.mannequins = new Mannequins(kit, "fine");
        createStationLight(kit, "playerLight").includedOnlyMeshes = [...this.mannequins.meshes];
    }

    /** Draws the body with its hands where they are now. */
    public step(seconds: number): void {
        const { parts } = poseAtMachine(this.hands, (goal) => this.body.step(seconds, goal));
        this.mannequins.draw([{ parts, look: 0, isSeenFromInside: true }]);
    }
}
