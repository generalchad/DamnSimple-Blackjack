import { WEIGHTLESS } from "../figures/LivingBody";
import { sketchSitting } from "../figures/Sitting";
import { buildFigure, FigureHands } from "../figures/Skeleton";
import type { Point } from "../figures/Space";
import { SLOT_SEAT } from "./TapHands";

/** Where somebody has their hands, and what the hands do. */
export interface PlayingHands {
    readonly places: { readonly left: Point; readonly right: Point };
    readonly poses: FigureHands;
}

/** Everything that is drawn of somebody at a slot machine, and where their eyes are. */
export function poseAtMachine({ places, poses }: PlayingHands, enliven = WEIGHTLESS): ReturnType<typeof buildFigure> {
    const { place, heading } = SLOT_SEAT;
    const sketch = sketchSitting(place, heading, places);
    const body = enliven({ place, heading, sketch, hands: poses, isSeated: true });
    return buildFigure(body.sketch, body.heading, poses);
}
