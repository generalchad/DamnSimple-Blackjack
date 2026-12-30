import { distanceBetween, FloorPoint, headingVector } from "../FloorGeometry";
import { CASINO_FLOOR } from "../CasinoFloor";
import { outlineContains } from "../FloorOutline";
import { DOOR_HEIGHT, ENCLOSURE_HEIGHTS, readCasinoMap } from "../CasinoMap";
import casinoMap from "../casino-map.json";
import { buildFloorLayout } from "../FloorLayout";
import { doorwaySides, stationHeight } from "../FloorSurfaces";
import { Eyes, pointAtHeight, seenThrough } from "../FloorTap";

const destinationOfTap = (...tap: Parameters<typeof seenThrough>) => seenThrough(...tap)?.destination ?? null;

const HEIGHT = 1.6;
const { rooms, spawn, stations } = CASINO_FLOOR;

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
        const spot = { x: 0.7, z: -9 };
        const { point, heading } = destinationOfTap(CASINO_FLOOR, eyesOn(spawn.position, spot, 0), 0, 0)!;
        expect(distanceBetween(point, spot)).toBeLessThan(0.01);
        expect(heading).toBeUndefined();
    });

    it("right of the middle goes to the right, and lower comes nearer", () => {
        const eyes = eyesAt(spawn.position, 0, 0.6);
        const middle = destinationOfTap(CASINO_FLOOR, eyes, 0, 0)!.point;
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0.3, 0)!.point.x).toBeGreaterThan(0.2);
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0, -0.5)!.point.z).toBeLessThan(middle.z);
    });

    it("finds the same spot off the middle as in it", () => {
        const spot = { x: 0.7, z: -9 };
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
            stationHeight(
                station,
                rooms.find(({ id }) => id === station.roomId)!,
            ) * 0.9,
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
            expect(outlineContains(leadsTo.outline, point)).toBe(true);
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
        const eyes = eyesOn(spawn.position, { x: 0, z: -10 }, ENCLOSURE_HEIGHTS.walls);
        expect(destinationOfTap(CASINO_FLOOR, eyes, 0, 0)).toBeNull();
    });

    it("in a tall room reaches the wall above where other ceilings are, and no further than its own", () => {
        const tall = buildFloorLayout(
            readCasinoMap({
                ...casinoMap,
                rooms: casinoMap.rooms.map((room) => (room.id === "card-pit" ? { ...room, height: 6 } : room)),
            }),
        );
        const [table] = stations.filter(({ id }) => id === "blackjack-1");
        const tapAt = (height: number) =>
            destinationOfTap(tall, eyesOn(table.approach, { x: table.approach.x, z: 16 }, height), 0, 0);
        expect(tapAt(5)!.point.z).toBeCloseTo(16 - 0.15 - 1.2, 1);
        expect(tapAt(6.5)).toBeNull();
    });
});

describe("looking at the floor", () => {
    const [table] = stations.filter(({ id }) => id === "blackjack-1");

    it("tells a table from the carpet beside it, and how high the line of sight meets it", () => {
        const eyes = eyesOn(table.approach, table.centre, 0.5);
        const onTable = seenThrough(CASINO_FLOOR, eyes, 0, 0)!;
        expect(onTable.station).toBe(table);
        expect(onTable.height).toBeGreaterThan(0.5);
        const carpet = { x: 0.7, z: -9 };
        const onCarpet = seenThrough(CASINO_FLOOR, eyesOn(spawn.position, carpet, 0), 0, 0)!;
        expect([onCarpet.station, onCarpet.height]).toEqual([null, 0]);
    });

    it("sees into a room from above it", () => {
        const above = { ...eyesAt({ x: table.centre.x, z: table.centre.z - 4 }, 0, Math.atan2(7, 4)), height: 7 };
        expect(seenThrough(CASINO_FLOOR, above, 0, 0)!.station).toBe(table);
    });

    it("follows a height through whatever is in the way", () => {
        const eyes = eyesOn(spawn.position, { x: 0, z: 14 }, 0.7);
        expect(distanceBetween(pointAtHeight(eyes, 0, 0, 0.7)!, { x: 0, z: 14 })).toBeLessThan(0.01);
    });

    it("finds no place at a height that it looks away from", () => {
        expect(pointAtHeight(eyesAt(spawn.position, 0, -0.3), 0, 0, 0.7)).toBeNull();
        expect(pointAtHeight(eyesAt(spawn.position, 0), 0, 0, 0.7)).toBeNull();
    });
});
