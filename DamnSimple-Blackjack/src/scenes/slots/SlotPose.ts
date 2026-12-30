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

/**
 * Everything that is drawn of somebody at a slot machine, and where their eyes are.
 * @param leansBack How far back they lean to see more of it, in metres.
 */
export function poseAtMachine(
    { places, poses }: PlayingHands,
    leansBack = 0,
    enliven = WEIGHTLESS,
): ReturnType<typeof buildFigure> {
    const { place, heading } = SLOT_SEAT;
    const sketch = sketchSitting(place, heading, places, leansBack);
    const body = enliven({ place, heading, sketch, hands: poses, isSeated: true });
    return buildFigure(body.sketch, body.heading, poses);
}
