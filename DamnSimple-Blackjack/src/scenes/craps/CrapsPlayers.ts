import { cast } from "../../casino/cast/Cast";
import { headingVector } from "../../casino/floor/FloorGeometry";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import type { TableSpot, Vector } from "../../core/dice/DiceMotion";
import type { FloorKit } from "../floor/FloorKit";
import { createStationLight } from "../floor/StationLight";
import { buildOf, findCharacter } from "../figures/characters/Characters";
import { LivingBody } from "../figures/LivingBody";
import { axesOf } from "../figures/Skeleton";
import { moved } from "../figures/Space";
import { Mannequins } from "../figures/Mannequins";
import type { HandAct } from "../seats/SeatHands";
import { CRAPS_PLACES, inRoom, onFelt } from "./CrapsPlaces";
import { poseAtRail } from "./CrapsStance";
import { DiceArm } from "./DiceArm";

export interface CrapsPlayer {
    /** Which of the table's places they have. */
    readonly place: number;
    /** The number of their seat. */
    readonly seat: number;
    readonly isMe: boolean;
}

interface Member {
    readonly player: CrapsPlayer;
    readonly arm: DiceArm;
    readonly body: LivingBody;
    /** From 0 facing the table to 1 facing the end that the dice fly to. */
    turned: number;
}

/** How quickly somebody turns to throw and back, as a share of the way each second. */
const TURN_RATE = 5;

/**
 * A player who bets looks from this far ahead of their figure's eyes, in metres. They look down so steeply that they
 * would otherwise see where their own arms begin.
 */
const EYES_AHEAD = 0.16;

/** Everybody who stands round a Craps table. */
export class CrapsPlayers {
    private readonly mannequins: Mannequins;
    private members: readonly Member[] = [];
    private readonly eyes = new Map<string, Vector>();

    /** @param kit A kit whose root stands on the floor under the table. */
    constructor(
        kit: FloorKit,
        private readonly isInstant: () => boolean,
    ) {
        const light = createStationLight(kit, "playersLight");
        this.mannequins = new Mannequins(kit, "fine", (mesh) => light.includedOnlyMeshes.push(mesh));
        light.includedOnlyMeshes = [...this.mannequins.meshes];
    }

    /** Has these people at the table, and nobody else. */
    public gather(players: readonly CrapsPlayer[]): void {
        this.members = players.map((player) => {
            const known = this.members.find((member) => member.player.place === player.place);
            const arm = known?.arm ?? new DiceArm(CRAPS_PLACES[player.place], this.isInstant);
            const body = known?.body ?? new LivingBody(this.isInstant, player.place);
            return { player, arm, body, turned: known?.turned ?? 0 };
        });
    }

    public armAt(place: number): DiceArm | null {
        return this.members.find(({ player }) => player.place === place)?.arm ?? null;
    }

    /** Has somebody do something with chips on a spot. */
    public act(place: number, act: HandAct, at: TableSpot): void {
        this.armAt(place)?.act(act, inRoom(at));
    }

    /**
     * Where the eyes of somebody are, in scene units from the middle of the felt. They stay there while the body
     * breathes and moves its hands.
     */
    public eyesAt(place: number, isThrowing: boolean): Vector {
        const key = `${place} ${isThrowing}`;
        const known = this.eyes.get(key);
        if (known !== undefined) {
            return known;
        }
        const arm = new DiceArm(CRAPS_PLACES[place]);
        const turned = isThrowing ? 1 : 0;
        const { eyes } = poseAtRail(CRAPS_PLACES[place], { hands: arm.places, poses: arm.poses, turned });
        const { ahead } = axesOf(headingVector(CRAPS_PLACES[place].heading));
        const found = onFelt(moved(eyes, [ahead, isThrowing ? 0 : EYES_AHEAD]));
        this.eyes.set(key, found);
        return found;
    }

    /**
     * @param lookAt Where on the felt everybody looks, or null when nothing is going on.
     * @param isInOwnHead Whether the player looks out of the head of their own figure.
     */
    public step(seconds: number, lookAt: TableSpot | null, isInOwnHead: boolean): void {
        const target = lookAt && {
            x: lookAt.x / SCENE_UNITS_PER_METRE,
            z: lookAt.z / SCENE_UNITS_PER_METRE,
        };
        this.mannequins.draw(
            this.members.map((member) => {
                const { player, arm, body } = member;
                arm.step(seconds);
                const goal = arm.isTurned ? 1 : 0;
                member.turned += (goal - member.turned) * (this.isInstant() ? 1 : 1 - Math.exp(-TURN_RATE * seconds));
                const character = findCharacter(cast.at(player.seat, player.isMe));
                body.build = buildOf(character);
                const figure = poseAtRail(
                    CRAPS_PLACES[player.place],
                    { hands: arm.places, poses: arm.poses, turned: member.turned, lookAt: target },
                    (wanted) => body.step(seconds, wanted),
                );
                return { ...figure, character, look: player.place, isSeenFromInside: player.isMe && isInOwnHead };
            }),
        );
    }
}
