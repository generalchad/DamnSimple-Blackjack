import { cast } from "../../casino/cast/Cast";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { FloorKit } from "../floor/FloorKit";
import { createBrass } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import { buildStool } from "../floor/Stool";
import { buildOf, findCharacter } from "../figures/characters/Characters";
import { Enliven, LivingBody, WEIGHTLESS } from "../figures/LivingBody";
import { Mannequins } from "../figures/Mannequins";
import { sketchSitting } from "../figures/Sitting";
import { buildFigure, Figure } from "../figures/Skeleton";
import { lift, Point } from "../figures/Space";
import { HandAct, SeatHands, SeatPlace } from "./SeatHands";

export interface Sitter {
    /** Which of the table's places they sit at. */
    readonly seat: number;
    readonly isMe: boolean;
}

interface Member {
    readonly sitter: Sitter;
    readonly hands: SeatHands;
    readonly body: LivingBody;
}

/** The stools round a table, and everybody who sits on them. */
export class SeatedCompany {
    private readonly mannequins: Mannequins;
    private members: readonly Member[] = [];
    private readonly eyes = new Map<number, Point>();

    /**
     * @param kit A kit whose root stands on the floor under the table.
     * @param seats Every place at the table, on its plan in metres.
     */
    constructor(
        kit: FloorKit,
        private readonly seats: readonly SeatPlace[],
        private readonly isInstant: () => boolean,
    ) {
        const light = createStationLight(kit, "seatLight");
        this.mannequins = new Mannequins(kit, "fine", (mesh) => light.includedOnlyMeshes.push(mesh));
        const stools = buildStool(kit, createBrass(kit));
        stools.forEach((mesh) =>
            kit.repeat(
                mesh,
                seats.map(({ place }) => place),
            ),
        );
        light.includedOnlyMeshes = [...stools, ...this.mannequins.meshes];
    }

    /** Where the eyes of somebody at a place are, above the floor. */
    public eyesAt(seat: number): Point {
        const place = this.seats[seat];
        const eyes = this.eyes.get(seat) ?? this.pose(place, new SeatHands(place)).eyes;
        this.eyes.set(seat, eyes);
        return eyes;
    }

    private pose({ place, heading }: SeatPlace, hands: SeatHands, enliven: Enliven = WEIGHTLESS): Figure {
        const { places, poses } = hands;
        const sketch = sketchSitting(place, heading, places);
        const body = enliven({ place, heading, sketch, hands: poses, isSeated: true });
        return buildFigure(body.sketch, body.heading, poses);
    }

    /** Seats these people, and nobody else. */
    public seat(sitters: readonly Sitter[]): void {
        this.members = sitters
            .filter(({ seat }) => this.seats[seat] !== undefined)
            .map((sitter) => {
                const known = this.members.find((member) => member.sitter.seat === sitter.seat);
                const hands = known?.hands ?? new SeatHands(this.seats[sitter.seat], this.isInstant);
                const body = known?.body ?? new LivingBody(this.isInstant, sitter.seat);
                return { sitter, hands, body };
            });
    }

    /** Has somebody do something with their right hand, at a place on the felt. */
    public act(seat: number, act: HandAct, at: FlatVector): void {
        const { felt } = this.seats[seat] ?? { felt: 0 };
        this.members.find(({ sitter }) => sitter.seat === seat)?.hands.start(act, lift(at, felt));
    }

    /** @param isInOwnHead Whether the player looks out of the head of their own figure. */
    public step(seconds: number, isInOwnHead: boolean): void {
        this.mannequins.draw(
            this.members.map(({ sitter, hands, body }) => {
                hands.step(seconds);
                const { seat, isMe } = sitter;
                const character = findCharacter(cast.at(seat, isMe));
                body.build = buildOf(character);
                const figure = this.pose(this.seats[seat], hands, (goal) => body.step(seconds, goal));
                return { ...figure, character, look: seat, isSeenFromInside: isMe && isInOwnHead };
            }),
        );
    }
}
