import { CASINO_LEVELS } from "../CasinoBuilding";
import { headingVector } from "../FloorGeometry";
import type { FloorStation } from "../FloorLayout";
import type { StationKindId } from "../StationKinds";
import { placeAtStation } from "../VisitorSeats";

const STATIONS = CASINO_LEVELS.flatMap(({ layout }) => layout.stations);

function stationOf(wanted: StationKindId): FloorStation {
    return STATIONS.find(({ kind }) => kind === wanted)!;
}

it.each<StationKindId>(["blackjack", "baccarat"])(
    "seats the players of %s on a stool each, facing the table",
    (kind) => {
        const station = stationOf(kind);
        const places = [0, 1, 2, 3].map((index) => placeAtStation(station, index));
        for (const { point, heading, isSeated } of places) {
            const ahead = headingVector(heading);
            const { centre } = station;
            expect(isSeated).toBe(true);
            expect((centre.x - point.x) * ahead.x + (centre.z - point.z) * ahead.z).toBeGreaterThan(0.5);
        }
        expect(new Set(places.map(({ point }) => `${point.x} ${point.z}`)).size).toBe(4);
        expect(placeAtStation(station, 4).isSeated).toBe(false);
    },
);

it.each<StationKindId>(["darts", "slots-classic"])("stands the players of %s beside each other", (kind) => {
    const station = stationOf(kind);
    const [first, second] = [0, 1].map((index) => placeAtStation(station, index));
    expect(first).toEqual({ point: station.approach, heading: station.heading, isSeated: false });
    expect(Math.hypot(second.point.x - first.point.x, second.point.z - first.point.z)).toBeGreaterThan(0.7);
});
