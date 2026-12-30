import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import type { FloorKit } from "../floor/FloorKit";
import { FELT_HEIGHT } from "../floor/RoundEndedTable";
import type { Point } from "../figures/Space";
import type { HandAct } from "./SeatHands";
import { MIDDLE_SEAT, RoundEndedShape, seatsAlong } from "./SeatPlaces";
import { SeatedCompany } from "./SeatedCompany";
import { lookAtAll, ScreenEdges, Sight } from "./Sight";
import { TableEyes } from "./TableEyes";
import { ViewChoice } from "./ViewChoice";

/** The player at a table with rounded ends, and what they see. */
export class RoundEndedSeats {
    public readonly eyes: TableEyes;
    private readonly company: SeatedCompany;

    /**
     * @param kit A kit whose root stands on the floor under the table.
     * @param mustSee What the player's own view must show, in scene units from the middle of the felt.
     */
    constructor(
        kit: FloorKit,
        camera: UniversalCamera,
        shape: RoundEndedShape,
        private readonly mustSee: readonly Point[],
    ) {
        this.company = new SeatedCompany(kit, seatsAlong(shape, FELT_HEIGHT), prefersReducedMotion);
        this.company.seat([{ seat: MIDDLE_SEAT, isMe: true }]);
        this.eyes = kit.own(new TableEyes(camera, new ViewChoice(), prefersReducedMotion));
    }

    /** @param x In scene units from the middle of the felt, as `z` is. */
    public act(act: HandAct, { x, z }: { readonly x: number; readonly z: number }): void {
        this.company.act(MIDDLE_SEAT, act, { x: x / SCENE_UNITS_PER_METRE, z: z / SCENE_UNITS_PER_METRE });
    }

    public step(seconds: number, above: Sight, aspect: number, edges: ScreenEdges): void {
        const { x, y, z } = this.company.eyesAt(MIDDLE_SEAT);
        const eye = {
            x: x * SCENE_UNITS_PER_METRE,
            y: (y - FELT_HEIGHT) * SCENE_UNITS_PER_METRE,
            z: z * SCENE_UNITS_PER_METRE,
        };
        this.eyes.step(seconds, above, lookAtAll(eye, this.mustSee, aspect, edges));
        this.company.step(seconds, this.eyes.isInOwnHead);
    }
}
