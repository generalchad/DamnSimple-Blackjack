import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { Pose } from "../../multiplayer/MatchProtocol";
import type { FloorKit } from "../floor/FloorKit";
import type { BoardPerson } from "../matches/MatchBoard";
import { ComputerBody, PlannedShot } from "./ComputerBody";
import { BodyTrail } from "../figures/BodyTrail";
import { blendBodies, CueBody, PLAIN_CUE, readBody } from "./CueBody";
import { CueFigure } from "./CueFigure";
import { headingOf } from "./CuePlayer";
import { minus } from "./CueStance";
import { CueMaterials, createCueMaterials } from "./CueStick";
import type { ShotReader } from "./FigureActor";
import { SoftShadows } from "../figures/SoftShadows";
import { standNear, TableEdge } from "./TableWalk";

/** What goes on at the table, as far as it moves the figures. */
export interface TableMoment {
    /** The seat of whoever gets ready for a shot, and the ball that they are about to hit. */
    readonly turn: { readonly seatId: string; readonly ball: FlatVector } | null;
    /** What somebody does whose shot is being shown. */
    readonly strike: { readonly seatId: string; readonly body: CueBody } | null;
    readonly readShot: ShotReader;
}

interface Member {
    readonly person: BoardPerson;
    readonly trail: BodyTrail<CueBody>;
    readonly computer: ComputerBody;
    body: CueBody;
}

/** People arrive on the side that the door of the table is on, next to each other. */
const ARRIVAL = { gap: 0.62, apart: 0.95 };
/** Nobody's head is drawn round the eyes of the player. */
const TOO_NEAR = 0.55;

const FLOOR_SHADOW = { height: 0.006, radius: 0.36 };
const MOST_PEOPLE = 8;

/** Where somebody stands who has just come to the table. */
export function arrivalPlace(edge: TableEdge, seatIndex: number): FlatVector {
    const step = Math.ceil(seatIndex / 2) * (seatIndex % 2 === 0 ? 1 : -1);
    return standNear(edge, { x: step * ARRIVAL.apart, z: edge.halfWidth + ARRIVAL.gap });
}

/** Everyone at the table, and what each of them is doing. */
export class CueCompany {
    private readonly figures = new Map<number, CueFigure>();
    private readonly materials: CueMaterials;
    private members: readonly Member[] = [];
    private readonly shadows: SoftShadows;
    private edge: TableEdge = { halfLength: 1, halfWidth: 1 };

    /**
     * @param cloth How high the cloth is above the floor, in metres.
     * @param onNewFigure Hears of the meshes of everyone each time that somebody new comes.
     */
    constructor(
        private readonly kit: FloorKit,
        private readonly cloth: number,
        private readonly isInstant: () => boolean,
        private readonly onNewFigure: () => void,
    ) {
        this.materials = createCueMaterials(kit);
        this.shadows = new SoftShadows(kit, null, FLOOR_SHADOW.height, MOST_PEOPLE);
    }

    public get meshes(): readonly Mesh[] {
        return [...this.figures.values()].flatMap(({ meshes }) => meshes);
    }

    public get me(): BoardPerson | null {
        return this.members.find(({ person }) => person.isMe)?.person ?? null;
    }

    public personOf(seatId: string): BoardPerson | null {
        return this.members.find(({ person }) => person.seatId === seatId)?.person ?? null;
    }

    /** The seats that the computer plays for. */
    public get computers(): readonly string[] {
        return this.members.filter(({ person }) => person.level !== null).map(({ person }) => person.seatId);
    }

    public playing(player: number | null): BoardPerson | null {
        return player === null ? null : (this.members.find(({ person }) => person.player === player)?.person ?? null);
    }

    /** Whether somebody's figure is down over the cue. */
    public isDown(seatId: string): boolean {
        const person = this.personOf(seatId);
        return person !== null && this.figures.get(person.seatIndex)?.isDown === true;
    }

    /** What somebody else is doing now. */
    public bodyOf(seatId: string): CueBody | null {
        return this.members.find(({ person }) => person.seatId === seatId)?.body ?? null;
    }

    public useTable(edge: TableEdge): void {
        this.edge = edge;
        this.members = this.members.map(({ person }) => this.join(person));
    }

    public seat(people: readonly BoardPerson[]): void {
        this.members = people.map((person) => {
            const known = this.members.find((member) => member.person.seatId === person.seatId);
            return known === undefined ? this.join(person) : { ...known, person };
        });
        for (const [seatIndex, figure] of this.figures) {
            if (!people.some((person) => person.seatIndex === seatIndex)) {
                figure.show("hidden");
            }
        }
    }

    private join(person: BoardPerson): Member {
        if (!this.figures.has(person.seatIndex)) {
            const { kit, materials, cloth, isInstant, onNewFigure } = this;
            this.figures.set(
                person.seatIndex,
                new CueFigure(kit, person.seatIndex, materials, cloth, isInstant, onNewFigure),
            );
            onNewFigure();
        }
        const place = arrivalPlace(this.edge, person.seatIndex);
        return {
            person,
            trail: new BodyTrail(blendBodies),
            computer: new ComputerBody(this.edge, place, this.isInstant),
            body: {
                posture: "carry",
                place,
                heading: headingOf(minus({ x: 0, z: 0 }, place)),
                ...PLAIN_CUE,
                ball: null,
            },
        };
    }

    /** Takes in what somebody else's figure does on their own screen. */
    public takePose(seatId: string, pose: Pose, nowMs: number): void {
        const body = readBody(pose);
        if (body !== null) {
            this.members.find(({ person }) => person.seatId === seatId)?.trail.add(body, nowMs);
        }
    }

    /** Sends the computer in a seat to its next shot, or out of the way when there is none. */
    public send(seatId: string, plan: PlannedShot | null): void {
        const computer = this.members.find(({ person }) => person.seatId === seatId)?.computer;
        if (plan === null) {
            computer?.rest();
        } else {
            computer?.goTo(plan);
        }
    }

    /** @param own What the player's own figure does. */
    public step(seconds: number, nowMs: number, own: CueBody, { turn, strike, readShot }: TableMoment): void {
        for (const member of this.members) {
            const { person, trail, computer } = member;
            const { seatId, seatIndex, isMe, level } = person;
            const isStriking = strike?.seatId === seatId;
            if (isMe) {
                member.body = own;
            } else {
                // The computer goes on walking behind a shot of its own, and is back at it after that.
                const walked = level === null ? trail.at(nowMs) : computer.step(seconds);
                member.body = walked ?? member.body;
            }
            const body = isStriking ? strike.body : member.body;
            const ball = isStriking ? body.ball : turn?.seatId === seatId ? turn.ball : null;
            this.figures.get(seatIndex)?.step(seconds, isMe, body, ball, readShot);
        }
    }

    /**
     * Draws everyone.
     * @param eyes Where the player looks from, on the table's plan, or null for a look from above.
     */
    public show(eyes: { readonly place: FlatVector; readonly isInOwnHead: boolean } | null): void {
        this.shadows.lay(
            this.members.flatMap(({ person }) => {
                const place = this.figures.get(person.seatIndex)?.place ?? null;
                return place === null ? [] : [{ place, radius: FLOOR_SHADOW.radius }];
            }),
        );
        for (const { person } of this.members) {
            const figure = this.figures.get(person.seatIndex)!;
            const { place } = figure;
            if (person.isMe) {
                figure.show(eyes?.isInOwnHead ? "from-inside" : "whole");
            } else {
                const isTooNear =
                    eyes !== null &&
                    place !== null &&
                    Math.hypot(place.x - eyes.place.x, place.z - eyes.place.z) < TOO_NEAR;
                figure.show(isTooNear ? "hidden" : "whole");
            }
        }
    }
}
