import { turnBetween } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { BoardSpot, middleOf } from "../../games/darts/rules/DartBoard";
import { Stride } from "../figures/Walk";
import { AIMING, ArmState } from "./DartArm";
import type { DartBody } from "./DartBody";
import type { DartFigureState } from "./DartPose";

/** How quickly each part of a figure gets to where it should be, as a share of the difference each second. */
const RESPONSE = { place: 15, heading: 12, stand: 6, aim: 12, arm: 45 };
/** Steady enough to throw, and near enough to where they throw from, in metres. */
const STANDING = 0.94;
const IN_PLACE = 0.05;
/** Nobody runs faster than this, in metres a second, however far away they are from where they should be. */
const FASTEST = 4;

/** Moves a figure smoothly to whatever its player does. */
export class DartActor {
    private place: FlatVector | null = null;
    private heading = 0;
    private stand = 0;
    private aim: BoardSpot = middleOf(20, 3);
    private arm = AIMING;
    private distanceLeft = 0;
    private readonly stride: Stride;

    constructor(private readonly isInstant: () => boolean = () => false) {
        this.stride = new Stride(isInstant);
    }

    /** Whether they have taken their stand at the line. */
    public get isReady(): boolean {
        return this.stand > STANDING && this.distanceLeft < IN_PLACE;
    }

    /**
     * @param arm What the arm does in a throw that is being shown, or null for one that only aims.
     * @param hand How many darts they have in their hands, and whether one has just left the throwing hand.
     */
    public step(
        seconds: number,
        body: DartBody,
        arm: ArmState | null,
        hand: Pick<DartFigureState, "darts" | "hasLetGo">,
    ): DartFigureState {
        const isAtOnce = this.isInstant() || this.place === null;
        const share = (response: number): number => (isAtOnce ? 1 : 1 - Math.exp(-response * seconds));
        const mix = (from: number, to: number, response: number): number => from + (to - from) * share(response);

        const from = this.place ?? body.place;
        const distance = Math.hypot(body.place.x - from.x, body.place.z - from.z);
        const farthest = isAtOnce || distance === 0 ? 1 : (FASTEST * seconds) / distance;
        const step = Math.min(farthest, share(RESPONSE.place));
        const next = {
            x: from.x + (body.place.x - from.x) * step,
            z: from.z + (body.place.z - from.z) * step,
        };
        this.place = next;
        this.distanceLeft = distance * (1 - step);
        this.heading += turnBetween(this.heading, body.heading) * share(RESPONSE.heading);
        this.stand = mix(this.stand, body.isAtLine ? 1 : 0, RESPONSE.stand);
        this.aim = {
            right: mix(this.aim.right, body.aim.right, RESPONSE.aim),
            up: mix(this.aim.up, body.aim.up, RESPONSE.aim),
        };
        const { draw, reach } = arm ?? { draw: body.draw, reach: 0 };
        this.arm = { draw: mix(this.arm.draw, draw, RESPONSE.arm), reach: mix(this.arm.reach, reach, RESPONSE.arm) };
        return {
            place: next,
            heading: this.heading,
            stand: this.stand,
            stride: this.stride.step({ x: next.x - from.x, z: next.z - from.z }, seconds),
            aim: this.aim,
            arm: this.arm,
            darts: hand.darts,
            hasLetGo: hand.hasLetGo,
        };
    }
}
