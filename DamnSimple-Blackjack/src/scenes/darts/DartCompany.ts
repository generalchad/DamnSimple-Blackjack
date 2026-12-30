import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { cast } from "../../casino/cast/Cast";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { BoardSpot } from "../../games/darts/rules/DartBoard";
import type { Pose } from "../../multiplayer/MatchProtocol";
import { BodyTrail } from "../figures/BodyTrail";
import type { Steps } from "../figures/KeyWalk";
import type { Character } from "../figures/characters/Character";
import { buildOf, findCharacter } from "../figures/characters/Characters";
import { LivingBody } from "../figures/LivingBody";
import { Mannequins } from "../figures/Mannequins";
import { SoftShadows } from "../figures/SoftShadows";
import type { FloorKit } from "../floor/FloorKit";
import type { BoardPerson } from "../matches/MatchBoard";
import { DartActor } from "./DartActor";
import type { ArmState } from "./DartArm";
import { blendDartBodies, DartBody, readDartBody } from "./DartBody";
import { BOARD_Z, headingTo, THROWING_Z } from "./DartPlan";
import { DartPlayer } from "./DartPlayer";
import { DartPose, PlacedDart, poseDartPlayer } from "./DartPose";

/** What goes on at the board, as far as it moves the figures. */
export interface BoardMoment {
    /** Who throws now, and what they aim at. */
    readonly turn: { readonly seatId: string; readonly aim: BoardSpot; readonly darts: number } | null;
    /** What the arm does in a throw that is being shown, or null while they only aim. */
    readonly arm: ArmState | null;
    /** Whether a throw of theirs is being shown, and whether its dart has left the hand. */
    readonly isThrowing: boolean;
    readonly hasLetGo: boolean;
}

interface Member {
    readonly person: BoardPerson;
    readonly trail: BodyTrail<DartBody>;
    /** Walks the figure of a computer. */
    readonly walker: DartPlayer;
    readonly actor: DartActor;
    readonly living: LivingBody;
    body: DartBody;
    character: Character | null;
    pose: DartPose | null;
    place: FlatVector;
}

const STILL: Steps = { forward: 0, sideways: 0, turn: 0, isRunning: false };
/** Nobody's head is drawn round the eyes of the player. */
const TOO_NEAR = 0.55;
const FLOOR_SHADOW = { height: 0.009, radius: 0.36 };
const MOST_PEOPLE = 8;
const AT_LINE = { x: 0, z: THROWING_Z };

/** Everyone at a dartboard, and what each of them is doing. */
export class DartCompany {
    private readonly mannequins: Mannequins;
    private readonly shadows: SoftShadows;
    private members: readonly Member[] = [];

    constructor(
        kit: FloorKit,
        private readonly isInstant: () => boolean,
        /** Told about each mesh that comes later than the first ones. */
        onNewMesh: (mesh: Mesh) => void,
    ) {
        this.mannequins = new Mannequins(kit, "fine", onNewMesh);
        this.shadows = new SoftShadows(kit, null, FLOOR_SHADOW.height, MOST_PEOPLE);
    }

    public get meshes(): readonly Mesh[] {
        return this.mannequins.meshes;
    }

    public get me(): BoardPerson | null {
        return this.members.find(({ person }) => person.isMe)?.person ?? null;
    }

    public playing(player: number): BoardPerson | null {
        return this.members.find(({ person }) => person.player === player)?.person ?? null;
    }

    private memberAt(seatId: string): Member | undefined {
        return this.members.find(({ person }) => person.seatId === seatId);
    }

    public drawOf(seatId: string): number {
        return this.memberAt(seatId)?.body.draw ?? 0;
    }

    /** Whether somebody's figure stands at the line, ready to throw. */
    public isReady(seatId: string): boolean {
        const member = this.memberAt(seatId);
        return member !== undefined && member.body.isAtLine && member.actor.isReady;
    }

    /** The dart in somebody's throwing hand. */
    public dartOf(seatId: string): PlacedDart | null {
        return this.memberAt(seatId)?.pose?.ready ?? null;
    }

    public seat(people: readonly BoardPerson[]): void {
        this.members = people.map((person) => {
            const known = this.memberAt(person.seatId);
            if (known === undefined) {
                return this.join(person);
            }
            if (person.level !== null && known.person.level === null) {
                // The computer goes on from where the player was.
                known.walker.standAt(known.body.place, known.body.heading);
            }
            return { ...known, person };
        });
    }

    private join(person: BoardPerson): Member {
        const walker = new DartPlayer(person.seatIndex, this.isInstant);
        const { place, heading } = walker;
        return {
            person,
            trail: new BodyTrail(blendDartBodies),
            walker,
            actor: new DartActor(this.isInstant),
            living: new LivingBody(this.isInstant, person.seatIndex),
            body: { isAtLine: false, place, heading, aim: { right: 0, up: 0 }, draw: 0 },
            character: null,
            pose: null,
            place,
        };
    }

    /** Takes in what somebody else's figure does on their own screen. */
    public takePose(seatId: string, pose: Pose, nowMs: number): void {
        const body = readDartBody(pose);
        if (body !== null) {
            this.memberAt(seatId)?.trail.add(body, nowMs);
        }
    }

    /** @param own What the player's own figure does. */
    public step(seconds: number, nowMs: number, own: DartBody, moment: BoardMoment): void {
        for (const member of this.members) {
            const { person, trail, actor, living } = member;
            const turn = moment.turn?.seatId === person.seatId ? moment.turn : null;
            const wanted = person.isMe
                ? own
                : person.level === null
                  ? trail.at(nowMs)
                  : walkComputer(member.walker, seconds, turn?.aim ?? null);
            member.body = wanted ?? member.body;
            const isThrowing = turn !== null && moment.isThrowing;
            const body = isThrowing ? { ...atLine(member.body), aim: turn.aim } : member.body;
            const state = actor.step(seconds, body, isThrowing ? moment.arm : null, {
                darts: turn?.darts ?? 0,
                hasLetGo: isThrowing && moment.hasLetGo,
            });
            // Somebody else may not have been seen at the line yet when the news of their throw comes.
            if (isThrowing) {
                member.body = body;
            }
            member.character = findCharacter(cast.at(person.seatIndex, person.isMe));
            living.build = buildOf(member.character);
            member.pose = poseDartPlayer(state, (goal) => living.step(seconds, goal));
            member.place = state.place;
        }
    }

    /**
     * Draws everyone, and returns the darts in their hands.
     * @param eyes Where the player looks from, or null for a look at the board alone.
     */
    public show(eyes: { readonly place: FlatVector; readonly isInOwnHead: boolean } | null): readonly PlacedDart[] {
        const shown = this.members.filter(({ person, place }) => {
            const isNear = eyes !== null && Math.hypot(place.x - eyes.place.x, place.z - eyes.place.z) < TOO_NEAR;
            return person.isMe || !isNear;
        });
        this.shadows.lay(this.members.map(({ place }) => ({ place, radius: FLOOR_SHADOW.radius })));
        this.mannequins.draw(
            shown.flatMap(({ person, character, pose }) =>
                pose === null
                    ? []
                    : [
                          {
                              ...pose,
                              character,
                              look: person.seatIndex,
                              isSeenFromInside: person.isMe && eyes?.isInOwnHead === true,
                          },
                      ],
            ),
        );
        return shown.flatMap(({ pose }) =>
            pose === null ? [] : [...(pose.ready === null ? [] : [pose.ready]), ...pose.spare],
        );
    }
}

function atLine(body: DartBody): DartBody {
    return body.isAtLine
        ? body
        : { ...body, isAtLine: true, place: AT_LINE, heading: headingTo(AT_LINE, { x: 0, z: BOARD_Z }) };
}

/** @param aim What it aims at on its turn, or null while it waits for the others. */
function walkComputer(walker: DartPlayer, seconds: number, aim: BoardSpot | null): DartBody {
    if (aim !== null) {
        walker.walkToLine();
    } else if (walker.isAtLine) {
        walker.stepAside();
    }
    walker.step(seconds, STILL, aim !== null);
    const { isAtLine, place, heading } = walker;
    return { isAtLine, place, heading, aim: aim ?? { right: 0, up: 0 }, draw: 0 };
}
