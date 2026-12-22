import { distanceBetween, FloorPoint, headingVector } from "../FloorGeometry";
import { CASINO_FLOOR } from "../FloorLayout";
import { CEILING_HEIGHT, DOOR_HEIGHT, doorwaySides, stationHeight } from "../FloorSurfaces";
import { destinationOfTap, Eyes } from "../FloorTap";

const HEIGHT = 1.6;
const { spawn, stations } = CASINO_FLOOR;

function eyesAt(position: FloorPoint, heading: number, pitch = 0): Eyes {
    return { position, height: HEIGHT, heading, pitch, fieldOfView: 1, aspect: 16 / 9 };
}

/** Eyes turned so that a point in the room is in the middle of the view. */
function eyesOn(position: FloorPoint, point: FloorPoint, height: number): Eyes {
    const away = { x: point.x - position.x, z: point.z - position.z };
    return eyesAt(position, Math.atan2(away.x, away.z), Math.atan2(HEIGHT - height, distanceBetween(position, point)));
}

describe("tapping the view", () => {
    it("on the carpet goes to that spot", () => {
        const spot = { x: 0.7, z: -7 };
        const { point, heading } = destinationOfTap(CASINO_FLOOR, eyesOn(spawn.position, spot, 0), 0, 0)!;
        expect(distanceBetween(point, spot)).toBeLessThan(0.01);
        expect(heading).toBeUndefined();
    });

    it("right of the middle goes to the right, and lower comes nearer", () => {
        const eyes = eyesAt({ x: 0, z: -9 }, 0, 0.6);
        const middle = destinationOfTap(CASINO_FLOOR, eyes, 0, 0)!.point;
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0.3, 0)!.point.x).toBeGreaterThan(0.2);
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0, -0.5)!.point.z).toBeLessThan(middle.z);
    });

    it("finds the same spot off the middle as in it", () => {
        const spot = { x: 0.7, z: -7 };
        const eyes = eyesAt(spawn.position, 0.1, 0.5);
        const ahead = headingVector(eyes.heading);
        const away = { x: spot.x - eyes.position.x, y: -HEIGHT, z: spot.z - eyes.position.z };
        const flat = away.x * ahead.x + away.z * ahead.z;
        const depth = flat * Math.cos(eyes.pitch) - away.y * Math.sin(eyes.pitch);
        const up = away.y * Math.cos(eyes.pitch) + flat * Math.sin(eyes.pitch);
        const right = away.x * ahead.z - away.z * ahead.x;
        const reach = depth * Math.tan(eyes.fieldOfView / 2);
        const { point } = destinationOfTap(CASINO_FLOOR, eyes, right / reach / eyes.aspect, up / reach)!;
        expect(distanceBetween(point, spot)).toBeLessThan(0.01);
    });

    it.each(stations.map((station) => [station.id, station] as const))("on %s walks up to it", (_id, station) => {
        const back = headingVector(station.heading);
        const { approach, centre } = station;
        const eyes = eyesOn(
            { x: approach.x - back.x * 0.8, z: approach.z - back.z * 0.8 },
            centre,
            stationHeight(station) * 0.9,
        );
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0, 0)).toEqual({ point: approach, heading: station.heading });
    });

    it.each(doorwaySides(CASINO_FLOOR).map((side) => [side.leadsTo.name, side.room.name, side] as const))(
        "on the sign to the %s goes there from the %s",
        (_to, _from, { doorway: { centre }, facing, leadsTo }) => {
            const eyes = eyesOn(
                { x: centre.x + facing.x * 2.4, z: centre.z + facing.z * 2.4 },
                centre,
                DOOR_HEIGHT + 0.4,
            );
            const { point, heading } = destinationOfTap(CASINO_FLOOR, eyes, 0, 0)!;
            expect(point.x >= leadsTo.minX && point.x <= leadsTo.maxX).toBe(true);
            expect(point.z >= leadsTo.minZ && point.z <= leadsTo.maxZ).toBe(true);
            const ahead = headingVector(heading!);
            expect(ahead.x * facing.x + ahead.z * facing.z).toBeCloseTo(-1);
        },
    );

    it("over a low table goes to the wall behind it, and stops short of it", () => {
        const [table] = stations.filter(({ id }) => id === "blackjack-1");
        const eyes = eyesOn(table.approach, { x: table.approach.x, z: 16 }, HEIGHT);
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0, 0)!.point.z).toBeCloseTo(16 - 0.15 - 1.2, 1);
    });

    it("on the ceiling goes nowhere", () => {
        const eyes = eyesOn(spawn.position, { x: 0, z: -8 }, CEILING_HEIGHT);
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0, 0)).toBeNull();
    });
});
