import { CharacterId, characterOfPlayer } from "../../casino/cast/Cast";
import type { CasinoLevel } from "../../casino/floor/CasinoBuilding";
import { FloorPoint, headingVector } from "../../casino/floor/FloorGeometry";
import type { FloorStation } from "../../casino/floor/FloorLayout";
import { TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import { placeAtStation, StationPlace } from "../../casino/floor/VisitorSeats";
import { VisitorPlace, VisitorWalk } from "../../casino/floor/VisitorWalk";
import { floorPointOf, FloorVisitor, headingOfSpot } from "../../multiplayer/FloorProtocol";
import { buildOf, findCharacter } from "../figures/characters/Characters";
import { BodyGoal, LivingBody } from "../figures/LivingBody";
import { DrawnFigure, FigureDetail, Mannequins } from "../figures/Mannequins";
import { sketchSitting } from "../figures/Sitting";
import { buildFigure, Figure, FigureHands, handBehind } from "../figures/Skeleton";
import { SoftShadows } from "../figures/SoftShadows";
import type { Point } from "../figures/Space";
import { sketchStanding } from "../figures/Walk";
import { SeatHands } from "../seats/SeatHands";
import type { FloorKit } from "./FloorKit";

/** A room of the shared floor never holds more visitors than this. */
const MOST_PEOPLE = 40;
const SHADOW = { height: 0.008, radius: 0.36 };
const HANDS: FigureHands = { left: { kind: "open" }, right: { kind: "open" } };
/** How far away others are still drawn, and still have fingers. */
const FARTHEST = 28;
const FINGERS = 4;
/** More figures than this in view at once are made more simply. */
const MOST_FINE = 8;
/** Nobody's body is drawn round the player's eyes. */
const TOO_NEAR = 0.5;
/** A player's eyes are in front of their hips, so that they can see their feet past them. */
const EYES_AHEAD = 0.1;
/** Nobody sees somebody breathe from farther away than this. */
const BREATHES = 9;
/** Somebody this near to their stool has sat down. */
const SEATED = 0.06;

interface Person {
    readonly walk: VisitorWalk;
    readonly body: LivingBody;
    /** What was drawn last for somebody who rests, because they look the same in every frame. */
    resting: { readonly key: string; readonly figure: Figure } | null;
    place: VisitorPlace;
}

/** Where the tip of a finger is, in metres, and the way that it points. */
export interface PointedAt {
    readonly tip: Point;
    readonly way: Point;
}

/** Where the player looks from. */
export interface FloorEyes {
    readonly point: FloorPoint;
    /** Null when they look some other way than ahead, such as down at a table. */
    readonly heading: number | null;
}

/** How the player's own figure is drawn: whole, without the head for their own eyes, or not at all. */
export type OwnFigure = "whole" | "from-inside" | "hidden";

/** Everybody who stands or walks on the floor that the player sees, themselves too. */
export class FloorPeople {
    /** Only one of these draws at a time, so that everybody together takes one draw call for each shape. */
    private readonly figures: Readonly<Record<FigureDetail, Mannequins>>;
    private readonly shadows: SoftShadows;
    private readonly people = new Map<number, Person>();
    private readonly ownBody: LivingBody;

    constructor(
        kit: FloorKit,
        private readonly isInstant: () => boolean,
    ) {
        this.figures = { fine: new Mannequins(kit, "fine"), plain: new Mannequins(kit, "plain") };
        this.shadows = new SoftShadows(kit, null, SHADOW.height, MOST_PEOPLE);
        this.ownBody = new LivingBody(isInstant);
    }

    /**
     * Moves everybody on by a moment, and draws them.
     * @param ownStationId Where the player sits. The table draws the others there.
     */
    public step(
        seconds: number,
        level: { readonly index: number; readonly layout: CasinoLevel["layout"] },
        own: {
            readonly place: VisitorPlace;
            readonly character: CharacterId;
            readonly shown: OwnFigure;
            /** What the right hand points at, from near by. */
            readonly pointsAt: PointedAt | null;
        },
        visitors: ReadonlyMap<number, FloorVisitor>,
        eyes: FloorEyes,
        ownStationId: string | null,
    ): void {
        const drawn: DrawnFigure[] = [];
        const places: FloorPoint[] = [];
        const { point, heading } = own.place;
        const isSeenFromInside = own.shown === "from-inside";
        if (own.shown === "hidden") {
            this.ownBody.forget();
        } else {
            const ahead = headingVector(heading);
            const back = isSeenFromInside ? EYES_AHEAD : 0;
            const at = { x: point.x - ahead.x * back, z: point.z - ahead.z * back };
            // They turn about their eyes, so their place is under those and not under the hips.
            const standing = sketchStanding(at, heading);
            const { pointsAt } = own;
            const [sketch, hands] =
                pointsAt === null
                    ? [standing, HANDS]
                    : [
                          { ...standing, rightHand: handBehind(pointsAt.tip, pointsAt.way) },
                          { ...HANDS, right: { kind: "point", way: pointsAt.way } as const },
                      ];
            const character = findCharacter(own.character);
            this.ownBody.build = buildOf(character);
            const body = this.ownBody.step(seconds, { place: point, heading, sketch, hands, isSeated: false });
            drawn.push({ ...buildFigure(body.sketch, body.heading, hands), character, look: 0, isSeenFromInside });
            places.push(at);
        }
        const here = [...visitors.values()].filter((visitor) => {
            const station = level.layout.stations.find(({ id }) => id === visitor.stationId);
            const isHere = visitor.stationId === null ? visitor.level === level.index : station !== undefined;
            return isHere && (visitor.stationId === null || visitor.stationId !== ownStationId);
        });
        for (const id of this.people.keys()) {
            if (!here.some((visitor) => visitor.id === id)) {
                this.people.delete(id);
            }
        }
        for (const visitor of here.slice(0, MOST_PEOPLE - 1)) {
            const goal = goalOf(visitor, here, level.layout.stations);
            const person = this.personOf(visitor.id, goal);
            person.place = person.walk.step(goal, seconds);
            const { point: at, heading: facing } = person.place;
            const [awayX, awayZ] = [at.x - eyes.point.x, at.z - eyes.point.z];
            const distance = Math.hypot(awayX, awayZ);
            const ahead = eyes.heading === null ? null : headingVector(eyes.heading);
            const isBehind = ahead !== null && awayX * ahead.x + awayZ * ahead.z < -1;
            if (distance > FARTHEST || distance < TOO_NEAR || isBehind) {
                person.body.forget();
                continue;
            }
            const hasFingers = distance < FINGERS;
            const isSitting = goal.isSeated && Math.hypot(at.x - goal.point.x, at.z - goal.point.z) < SEATED;
            const { look } = visitor;
            const character = findCharacter(characterOfPlayer(visitor));
            const key = [at.x, at.z, facing]
                .map((value) => value.toFixed(3))
                .concat(String(isSitting), character?.id ?? "")
                .join();
            if (distance < BREATHES || person.resting?.key !== key) {
                const wanted = isSitting ? goalAtTable(goal) : goalOnFeet({ point: at, heading: facing });
                person.body.build = buildOf(character);
                const { sketch, heading: turned } = person.body.step(seconds, wanted);
                const figure = buildFigure(sketch, turned, wanted.hands, hasFingers);
                person.resting = { key: person.body.isAtRest ? key : "", figure };
            }
            drawn.push({ ...person.resting.figure, character, look, isSeenFromInside: false });
            places.push(at);
        }
        const isCrowd = drawn.length > MOST_FINE;
        this.figures.fine.draw(isCrowd ? [] : drawn);
        this.figures.plain.draw(isCrowd ? drawn : []);
        this.shadows.lay(places.map((place) => ({ place, radius: SHADOW.radius })));
    }

    private personOf(id: number, place: VisitorPlace): Person {
        const known = this.people.get(id);
        if (known !== undefined) {
            return known;
        }
        const person: Person = {
            walk: new VisitorWalk(place, this.isInstant),
            body: new LivingBody(this.isInstant, id),
            resting: null,
            place,
        };
        this.people.set(id, person);
        return person;
    }
}

/** Where somebody should be: at their spot, or with the others at their table. */
function goalOf(visitor: FloorVisitor, here: readonly FloorVisitor[], stations: readonly FloorStation[]): StationPlace {
    const station = stations.find(({ id }) => id === visitor.stationId);
    if (station === undefined) {
        return { point: floorPointOf(visitor), heading: headingOfSpot(visitor), isSeated: false };
    }
    return placeAtStation(
        station,
        here.filter(({ stationId, id }) => stationId === station.id && id < visitor.id).length,
    );
}

/** Somebody at rest on the stool that they walked to, with their hands on the table. */
function goalAtTable({ point, heading }: VisitorPlace): BodyGoal {
    const { places, poses } = new SeatHands({ place: point, heading, felt: TABLE_TOP_HEIGHT });
    return { place: point, heading, sketch: sketchSitting(point, heading, places), hands: poses, isSeated: true };
}

function goalOnFeet({ point, heading }: VisitorPlace): BodyGoal {
    return { place: point, heading, sketch: sketchStanding(point, heading), hands: HANDS, isSeated: false };
}
