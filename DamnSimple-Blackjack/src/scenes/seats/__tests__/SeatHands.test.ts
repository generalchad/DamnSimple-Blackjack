import { sketchSitting } from "../../figures/Sitting";
import { buildFigure } from "../../figures/Skeleton";
import { distance, Point } from "../../figures/Space";
import { STATION_KINDS } from "../../../casino/floor/StationKinds";
import { seatsAlong } from "../SeatPlaces";
import { HandAct, SeatHands, SeatPlace } from "../SeatHands";

const SEAT: SeatPlace = { place: { x: 0, z: 0.92 }, heading: Math.PI, felt: 0.85 };
const CARDS: Point = { x: 0, y: 0.85, z: 0.3 };
const SECONDS = 1 / 60;

/** Every place that the right hand is at until it rests again. */
function follow(hands: SeatHands): Point[] {
    const places: Point[] = [];
    while (hands.isBusy && places.length < 600) {
        hands.step(SECONDS);
        places.push(hands.places.right);
    }
    return places;
}

describe("the hands of a seated player", () => {
    it.each<HandAct>(["place", "take", "knock", "wave"])("%s over the felt, and come back", (act) => {
        const hands = new SeatHands(SEAT);
        const rest = hands.places.right;
        hands.start(act, CARDS);
        const way = follow(hands);
        expect(way.at(-1)).toEqual(rest);
        expect(Math.min(...way.map((place) => distance(place, CARDS)))).toBeLessThan(0.13);
        expect(Math.min(...way.map(({ y }) => y))).toBeGreaterThan(SEAT.felt + 0.02);
        expect(way.length * SECONDS).toBeLessThan(1);
    });

    it("go on from where they are when something else comes up", () => {
        const hands = new SeatHands(SEAT);
        hands.start("place", CARDS);
        for (let frame = 0; frame < 15; frame++) {
            hands.step(SECONDS);
        }
        const before = hands.places.right;
        hands.start("wave", CARDS);
        hands.step(SECONDS);
        expect(distance(before, hands.places.right)).toBeLessThan(0.03);
    });

    it("stay at rest for a player who asked for less motion", () => {
        const hands = new SeatHands(SEAT, () => true);
        hands.start("knock", CARDS);
        expect(hands.isBusy).toBe(false);
    });
});

describe("a seated figure", () => {
    it("leans forward for what is far away, and reaches it", () => {
        const hands = new SeatHands(SEAT);
        const reachFor = (right: Point) => sketchSitting(SEAT.place, SEAT.heading, { ...hands.places, right });
        const [near, far] = [reachFor(hands.places.right), reachFor(CARDS)];
        expect(far.chest.z).toBeLessThan(near.chest.z - 0.05);
        const { parts } = buildFigure(far, SEAT.heading, hands.poses);
        expect(Math.min(...parts.map(({ to }) => distance(to, CARDS)))).toBeLessThan(0.12);
    });

    it("keeps its legs under the table", () => {
        const { hips, ...sketch } = sketchSitting(SEAT.place, SEAT.heading, new SeatHands(SEAT).places);
        const { parts } = buildFigure({ hips, ...sketch }, SEAT.heading, new SeatHands(SEAT).poses);
        const underTable = parts.filter(({ from, to }) => Math.max(from.z, to.z) < 0.7 && Math.min(from.y, to.y) < 0.8);
        expect(underTable.length).toBeGreaterThan(0);
        expect(Math.max(...underTable.map(({ from, to, width }) => Math.max(from.y, to.y) + width / 2))).toBeLessThan(
            0.78,
        );
    });
});

describe("the seats along a table with rounded ends", () => {
    it("stand apart, outside the edge, and look at it", () => {
        const { space } = STATION_KINDS.baccarat;
        if (space.shape !== "table") {
            throw new Error("Players of Baccarat sit round a table.");
        }
        const seats = seatsAlong(space, SEAT.felt);
        for (const [index, { place, heading }] of seats.entries()) {
            const straight = (space.length - space.depth) / 2;
            const past = Math.max(0, Math.abs(place.x) - straight);
            expect(Math.hypot(past, place.z)).toBeGreaterThan(space.depth / 2 + 0.1);
            expect(Math.cos(heading)).toBeLessThan(-0.7);
            const next = seats[index + 1]?.place;
            if (next !== undefined) {
                expect(Math.hypot(next.x - place.x, next.z - place.z)).toBeGreaterThan(0.29);
            }
        }
    });
});
