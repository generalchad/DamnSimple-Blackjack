import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { SCENE_UNITS_PER_METRE, StationPlacement, TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import { RAIL_OUTER_RADIUS, SPOT_ARC_RADIUS, SPOT_COUNT, TABLE_ARC_CENTRE_Z } from "../../Constants";
import type { BlackjackCommand } from "../../game/BlackjackStation";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { CENTRE_SEAT_SLOT, seatSlotAngleRadians } from "../components/SeatArcLayout";
import { FloorKit } from "../floor/FloorKit";
import type { Point } from "../figures/Space";
import { HandAct, SeatPlace } from "./SeatHands";
import { SeatedCompany, Sitter } from "./SeatedCompany";
import { lookAtAll, ScreenEdges, Sight } from "./Sight";
import { TableEyes } from "./TableEyes";
import { ViewChoice } from "./ViewChoice";

/** How far the hips of a player are outside the padded edge, in metres. */
const SEAT_GAP = 0.17;
/** The parts of the screen that the action buttons and the readouts take. */
const EDGES: ScreenEdges = { left: 0.03, right: 0.17, top: 0.1, bottom: 0.08 };
/** What the dealer has: the cards, however many, and the shoe. */
const DEALER_SIDE: readonly Point[] = [
    { x: -2.3, y: 0, z: -2.9 },
    { x: 2.3, y: 0, z: -2.9 },
    { x: 4.4, y: 0, z: -2.6 },
];

/** Where each hand act goes: from the middle of the arc, and to the player's right of their spot. */
const ACT_SPOTS: Readonly<Record<HandAct, { readonly radius: number; readonly right: number }>> = {
    place: { radius: SPOT_ARC_RADIUS - 1, right: 0 },
    take: { radius: SPOT_ARC_RADIUS - 1, right: 0 },
    knock: { radius: SPOT_ARC_RADIUS + 0.3, right: 1.1 },
    wave: { radius: SPOT_ARC_RADIUS + 0.2, right: 0 },
};
const ACTS: Partial<Record<BlackjackCommand, HandAct>> = {
    hit: "knock",
    stand: "wave",
    double: "place",
    split: "place",
    takeInsurance: "place",
    declineInsurance: "wave",
    sameBet: "place",
};

/** A point on the felt in front of a seat, in scene units on the table's plan. */
function inFrontOf(slot: number, radius: number, right: number): Point {
    const angle = seatSlotAngleRadians(slot);
    return {
        x: radius * Math.sin(angle) - right * Math.cos(angle),
        y: 0,
        z: TABLE_ARC_CENTRE_Z + radius * Math.cos(angle) + right * Math.sin(angle),
    };
}

function seatPlace(slot: number): SeatPlace {
    const { x, z } = inFrontOf(slot, RAIL_OUTER_RADIUS + SEAT_GAP * SCENE_UNITS_PER_METRE, 0);
    return {
        place: { x: x / SCENE_UNITS_PER_METRE, z: z / SCENE_UNITS_PER_METRE },
        heading: seatSlotAngleRadians(slot) + Math.PI,
        felt: TABLE_TOP_HEIGHT,
    };
}

/** The players round a Blackjack table, and what the one at this screen sees. */
export class BlackjackSeats {
    public readonly eyes: TableEyes;
    private readonly kit: FloorKit;
    private readonly company: SeatedCompany;
    private ownSlot = CENTRE_SEAT_SLOT;
    private seated = "";

    /** @param placement Where the table stands on the casino floor. */
    constructor(camera: UniversalCamera, placement: StationPlacement, slots: number = SPOT_COUNT) {
        this.kit = new FloorKit(camera.getScene());
        this.kit.moveTo({ ...placement, y: 0 });
        const places = Array.from({ length: slots }, (_, slot) => seatPlace(slot));
        this.company = new SeatedCompany(this.kit, places, prefersReducedMotion);
        this.eyes = this.kit.own(new TableEyes(camera, new ViewChoice(), prefersReducedMotion));
    }

    /**
     * Seats these players, and nobody else.
     * @param ownSlot Where the player at this screen sits, or null until the server has said.
     */
    public seat(slots: readonly number[], ownSlot: number | null): void {
        this.ownSlot = ownSlot ?? CENTRE_SEAT_SLOT;
        const key = `${slots.join()} ${ownSlot}`;
        if (key !== this.seated) {
            this.seated = key;
            this.company.seat(slots.map((seat): Sitter => ({ seat, isMe: seat === ownSlot })));
        }
    }

    public act(act: HandAct, slot = this.ownSlot): void {
        const { radius, right } = ACT_SPOTS[act];
        const { x, z } = inFrontOf(slot, radius, right);
        this.company.act(slot, act, { x: x / SCENE_UNITS_PER_METRE, z: z / SCENE_UNITS_PER_METRE });
    }

    /** Has the player's hand do what they pressed a button for. */
    public perform(command: BlackjackCommand): void {
        const act = ACTS[command];
        if (act !== undefined) {
            this.act(act);
        }
    }

    public step(seconds: number, above: Sight, aspect: number): void {
        this.eyes.step(seconds, above, this.ownSight(aspect));
        this.company.step(seconds, this.eyes.isInOwnHead);
    }

    private ownSight(aspect: number): Sight {
        const { ownSlot } = this;
        const { x, y, z } = this.company.eyesAt(ownSlot);
        const eye = {
            x: x * SCENE_UNITS_PER_METRE,
            y: (y - TABLE_TOP_HEIGHT) * SCENE_UNITS_PER_METRE,
            z: z * SCENE_UNITS_PER_METRE,
        };
        const ownSide = [-1.6, 1.6].flatMap((right) => [
            inFrontOf(ownSlot, SPOT_ARC_RADIUS - 0.8, right),
            inFrontOf(ownSlot, SPOT_ARC_RADIUS + 0.8, right),
        ]);
        return lookAtAll(eye, [...ownSide, ...DEALER_SIDE], aspect, EDGES);
    }

    public dispose(): void {
        this.kit.dispose();
    }
}
