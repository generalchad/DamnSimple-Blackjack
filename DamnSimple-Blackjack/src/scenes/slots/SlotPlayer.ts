import { cast } from "../../casino/cast/Cast";
import { buildOf, findCharacter } from "../figures/characters/Characters";
import { LivingBody } from "../figures/LivingBody";
import { Mannequins } from "../figures/Mannequins";
import type { Point } from "../figures/Space";
import type { FloorKit } from "../floor/FloorKit";
import { createBrass } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import { buildStool } from "../floor/Stool";
import { PlayingHands, poseAtMachine } from "./SlotPose";
import { SLOT_SEAT } from "./TapHands";

/** Nobody can lean back farther than this, in metres. On a narrow screen the view does, and leaves the body out. */
const FARTHEST_BACK = 0.36;

/** The body of the player at a slot machine, as they see it themselves, and the stool that they have moved back. */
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
        const light = createStationLight(kit, "playerLight");
        this.mannequins = new Mannequins(kit, "fine", (mesh) => light.includedOnlyMeshes.push(mesh));
        const stool = buildStool(kit, createBrass(kit));
        stool.forEach((mesh) => kit.repeat(mesh, [SLOT_SEAT.place]));
        light.includedOnlyMeshes = [...stool, ...this.mannequins.meshes];
    }

    /** Draws the body with its hands where they are now. @param leansBack How far back the eyes are, in metres. */
    public step(seconds: number, leansBack: number): void {
        const character = findCharacter(cast.own);
        this.body.build = buildOf(character);
        const figure = poseAtMachine(this.hands, leansBack, (goal) => this.body.step(seconds, goal));
        this.mannequins.draw(
            leansBack > FARTHEST_BACK ? [] : [{ ...figure, character, look: 0, isSeenFromInside: true }],
        );
    }
}
