import { LivingBody, WEIGHTLESS } from "../figures/LivingBody";
import { Mannequins } from "../figures/Mannequins";
import { sketchSitting } from "../figures/Sitting";
import { buildFigure } from "../figures/Skeleton";
import type { Point } from "../figures/Space";
import type { FloorKit } from "../floor/FloorKit";
import { createStationLight } from "../floor/StationLight";
import { SLOT_SEAT, SlotArms } from "./SlotArms";

/** The body of the player at a slot machine, as they see it themselves. */
export class SlotPlayer {
    public readonly arms: SlotArms;
    /** Where their eyes are when they sit still, in metres. */
    public readonly eyes: Point;
    private readonly body: LivingBody;
    private readonly mannequins: Mannequins;

    /** @param kit A kit whose root stands on the floor under the cabinet. */
    constructor(kit: FloorKit, isInstant: () => boolean) {
        this.arms = new SlotArms(isInstant);
        this.body = new LivingBody(isInstant, 0);
        this.eyes = this.pose(WEIGHTLESS).eyes;
        this.mannequins = new Mannequins(kit, "fine");
        createStationLight(kit, "playerLight").includedOnlyMeshes = [...this.mannequins.meshes];
    }

    private pose(enliven: typeof WEIGHTLESS): ReturnType<typeof buildFigure> {
        const { place, heading } = SLOT_SEAT;
        const { places, poses } = this.arms;
        const sketch = sketchSitting(place, heading, places);
        const body = enliven({ place, heading, sketch, hands: poses, isSeated: true });
        return buildFigure(body.sketch, body.heading, poses);
    }

    /**
     * @param lever How far down the handle is, from 0 to 1.
     * @param isHolding Whether a hand has it.
     */
    public step(seconds: number, lever: number, isHolding: boolean): void {
        this.arms.step(seconds, lever, isHolding);
        const { parts } = this.pose((goal) => this.body.step(seconds, goal));
        this.mannequins.draw([{ parts, look: 0, isSeenFromInside: true }]);
    }
}
