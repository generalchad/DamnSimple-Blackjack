import type { FlatVector } from "../../casino/motion/FlatSurface";
import { FloorKit } from "../floor/FloorKit";
import { createBrass } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import { buildStool } from "../floor/Stool";
import { Mannequins } from "../figures/Mannequins";
import { sketchSitting } from "../figures/Sitting";
import { buildFigure, FigurePart } from "../figures/Skeleton";
import { lift, Point } from "../figures/Space";
import { HandAct, SeatHands, SeatPlace } from "./SeatHands";

export interface Sitter {
    /** Which of the table's places they sit at. */
    readonly seat: number;
    readonly isMe: boolean;
}

interface Figure {
    readonly sitter: Sitter;
    readonly hands: SeatHands;
    /** What was drawn last. Somebody whose hands rest looks the same in every frame. */
    parts: readonly FigurePart[] | null;
}

/** The stools round a table, and everybody who sits on them. */
export class SeatedCompany {
    private readonly mannequins: Mannequins;
    private figures: readonly Figure[] = [];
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
        this.mannequins = new Mannequins(kit, "fine");
        const stools = buildStool(kit, createBrass(kit));
        stools.forEach((mesh) =>
            kit.repeat(
                mesh,
                seats.map(({ place }) => place),
            ),
        );
        createStationLight(kit, "seatLight").includedOnlyMeshes = [...stools, ...this.mannequins.meshes];
    }

    /** Where the eyes of somebody at a place are, above the floor. */
    public eyesAt(seat: number): Point {
        const place = this.seats[seat];
        const eyes = this.eyes.get(seat) ?? this.pose(place, new SeatHands(place)).eyes;
        this.eyes.set(seat, eyes);
        return eyes;
    }

    private pose({ place, heading }: SeatPlace, hands: SeatHands): ReturnType<typeof buildFigure> {
        return buildFigure(sketchSitting(place, heading, hands.places), heading, hands.poses);
    }

    /** Seats these people, and nobody else. */
    public seat(sitters: readonly Sitter[]): void {
        this.figures = sitters
            .filter(({ seat }) => this.seats[seat] !== undefined)
            .map((sitter) => {
                const known = this.figures.find((figure) => figure.sitter.seat === sitter.seat);
                const hands = known?.hands ?? new SeatHands(this.seats[sitter.seat], this.isInstant);
                return { sitter, hands, parts: known?.parts ?? null };
            });
    }

    /** Has somebody do something with their right hand, at a place on the felt. */
    public act(seat: number, act: HandAct, at: FlatVector): void {
        const { felt } = this.seats[seat] ?? { felt: 0 };
        this.figures.find(({ sitter }) => sitter.seat === seat)?.hands.start(act, lift(at, felt));
    }

    /** @param isInOwnHead Whether the player looks out of the head of their own figure. */
    public step(seconds: number, isInOwnHead: boolean): void {
        this.mannequins.draw(
            this.figures.map((figure) => {
                const { sitter, hands } = figure;
                if (hands.isBusy || figure.parts === null) {
                    hands.step(seconds);
                    figure.parts = this.pose(this.seats[sitter.seat], hands).parts;
                }
                return { parts: figure.parts, look: sitter.seat, isSeenFromInside: sitter.isMe && isInOwnHead };
            }),
        );
    }
}
