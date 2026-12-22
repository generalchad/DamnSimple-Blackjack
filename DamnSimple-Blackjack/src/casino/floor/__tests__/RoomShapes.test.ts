import { readCasinoMap } from "../CasinoMap";
import { clearanceFrom, distanceBetween, FloorPoint, headingVector } from "../FloorGeometry";
import { buildFloorLayout, PLAYER_RADIUS, WALL_RADIUS } from "../FloorLayout";
import { canStandAt, clampToFloor, moveOnFloor, walkToward } from "../FloorMovement";
import { outlineContains } from "../FloorOutline";
import { nearestOn } from "../FloorPath";
import { findRoute } from "../FloorRoute";
import {
    borderOf,
    CEILING_HEIGHT,
    DOOR_HEIGHT,
    doorwaySides,
    ENCLOSURE_HEIGHTS,
    outerWallPanels,
    signOffset,
    wallPanels,
} from "../FloorSurfaces";
import { destinationOfTap, Eyes } from "../FloorTap";
import { findStationInReach } from "../StationTriggers";
import shapes from "./fixtures/map-shapes.json";

/** A round hall between a garden with a hedge and a room with a notch, which opens onto a slanted terrace with a fence. */
const FLOOR = buildFloorLayout(readCasinoMap(shapes));
const { stations, spawn } = FLOOR;
const roomNamed = (id: string) => FLOOR.rooms.find((room) => room.id === id)!;

function placesToStand(spacing: number): FloorPoint[] {
    const places: FloorPoint[] = [];
    for (let x = -12; x <= 16; x += spacing) {
        for (let z = -5; z <= 5; z += spacing) {
            if (canStandAt(FLOOR, { x, z })) places.push({ x, z });
        }
    }
    return places;
}

/** Walks to a place in short frames. Returns where the player ended, and how often they stood somewhere illegal. */
function follow(from: FloorPoint, target: FloorPoint) {
    let position = from;
    let trespasses = 0;
    for (const corner of findRoute(FLOOR, from, target)) {
        for (let status = "walking"; status === "walking";) {
            ({ position, status } = walkToward(FLOOR, position, corner, 0.08));
            trespasses += canStandAt(FLOOR, position) ? 0 : 1;
        }
    }
    return { position, trespasses };
}

/** Eyes with a point in the room in the middle of their view. */
function eyesOn(position: FloorPoint, point: FloorPoint, height: number): Eyes {
    const heading = Math.atan2(point.x - position.x, point.z - position.z);
    const pitch = Math.atan2(1.6 - height, distanceBetween(position, point));
    return { position, height: 1.6, heading, pitch, fieldOfView: 1, aspect: 16 / 9 };
}

describe("walking in rooms of any shape", () => {
    it("never leaves the floor or enters a wall, however long the frame", () => {
        const escapes: string[] = [];
        for (const from of placesToStand(0.8)) {
            for (let turn = 0; turn < 12; turn++) {
                const { x, z } = headingVector((turn * Math.PI) / 6);
                const to = moveOnFloor(FLOOR, from, { x: x * 3, z: z * 3 });
                if (!canStandAt(FLOOR, to)) escapes.push(`${from.x},${from.z} turn ${turn}`);
            }
        }
        expect(escapes).toEqual([]);
    });

    it("slides along a curved wall without catching", () => {
        // Down into the wall on the south side, and a little to the east.
        let position: FloorPoint = { x: -2, z: -4 };
        for (let frame = 0; frame < 60; frame++) {
            const next = moveOnFloor(FLOOR, position, { x: 0.05, z: -0.03 });
            expect(distanceBetween(position, next)).toBeGreaterThan(0.01);
            position = next;
        }
        expect(Math.hypot(position.x, position.z)).toBeCloseTo(5 - WALL_RADIUS - PLAYER_RADIUS, 4);
        expect(position.x).toBeGreaterThan(-0.5);
    });

    it("finds a way between any two places, through doorways in curved and slanted walls", () => {
        const places = placesToStand(1.3);
        const failures = places.filter((from, index) => {
            const to = places[(index * 7 + 3) % places.length];
            const { position, trespasses } = follow(from, to);
            return distanceBetween(position, to) > 1e-4 || trespasses > 0;
        });
        expect(places.length).toBeGreaterThan(50);
        expect(failures).toEqual([]);
    });

    it.each(stations.map((station) => [station.id, station] as const))("offers %s at its front", (id, station) => {
        const { position } = follow(spawn.position, station.approach);
        expect(distanceBetween(position, station.approach)).toBeLessThan(1e-4);
        expect(findStationInReach(FLOOR, position, station.heading)?.id).toBe(id);
    });

    it("turns a click outside into the nearest place to stand", () => {
        const chosen = clampToFloor(FLOOR, { x: 0, z: 9 });
        expect(Math.hypot(chosen.x, chosen.z)).toBeGreaterThan(5 - WALL_RADIUS - PLAYER_RADIUS - 0.15);
        expect(canStandAt(FLOOR, chosen)).toBe(true);
    });
});

describe("doorways at any angle", () => {
    const sides = doorwaySides(FLOOR);

    it("open into the room on each side", () => {
        expect(sides.map(({ room, leadsTo }) => `${room.id} to ${leadsTo.id}`).sort()).toEqual(
            [
                "hall to garden",
                "garden to hall",
                "hall to annex",
                "annex to hall",
                "annex to terrace",
                "terrace to annex",
            ].sort(),
        );
        for (const { room, leadsTo, facing, doorway } of sides) {
            const away = (metres: number) => ({
                x: doorway.centre.x + facing.x * metres,
                z: doorway.centre.z + facing.z * metres,
            });
            expect(outlineContains(room.outline, away(0.5))).toBe(true);
            expect(outlineContains(leadsTo.outline, away(-0.5))).toBe(true);
        }
    });

    it.each(sides.map((side) => [side.leadsTo.name, side.room.name, side] as const))(
        "have a sign to the %s that takes a player there from the %s",
        (_to, _from, { doorway: { centre }, facing, leadsTo }) => {
            const from = { x: centre.x + facing.x * 2, z: centre.z + facing.z * 2 };
            const { point, heading } = destinationOfTap(FLOOR, eyesOn(from, centre, DOOR_HEIGHT + 0.4), 0, 0)!;
            expect(outlineContains(leadsTo.outline, point)).toBe(true);
            const ahead = headingVector(heading!);
            expect(ahead.x * facing.x + ahead.z * facing.z).toBeCloseTo(-1);
        },
    );

    it("hang a wide sign clear of a wall that curves toward the player", () => {
        const offsets = new Map(sides.map(({ room, leadsTo, path }) => [`${room.id} ${leadsTo.id}`, signOffset(path)]));
        expect(offsets.get("annex terrace")).toBe(WALL_RADIUS);
        expect(offsets.get("garden hall")).toBe(WALL_RADIUS);
        const { doorway, facing } = sides.find(({ room, leadsTo }) => room.id === "hall" && leadsTo.id === "garden")!;
        const out = offsets.get("hall garden")!;
        const end = {
            x: doorway.centre.x + facing.x * out - facing.z * 1.25,
            z: doorway.centre.z + facing.z * out + facing.x * 1.25,
        };
        expect(Math.hypot(end.x, end.z)).toBeCloseTo(5 - WALL_RADIUS, 6);
    });
});

describe("walls of any shape", () => {
    it.each(["hall", "annex"])("face into the %s from the surface players bump against", (id) => {
        const room = roomNamed(id);
        for (const { from, to, facings } of wallPanels(FLOOR, room)) {
            [from, to].forEach((end, index) => {
                const depth = Math.min(...room.outline.sides.map((side) => nearestOn(side, end).distance));
                expect(depth).toBeLessThan(WALL_RADIUS + 1e-6);
                expect(Math.hypot(facings[index].x, facings[index].z)).toBeCloseTo(1);
            });
            const middle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
            const inFront = { x: middle.x + facings[0].x * 0.1, z: middle.z + facings[0].z * 0.1 };
            // In a sharp corner a panel runs on into the other wall, where nobody sees it.
            const isBuried = FLOOR.obstacles.some((wall) => clearanceFrom(middle, wall).distance < -0.005);
            expect(isBuried || outlineContains(room.outline, inFront)).toBe(true);
        }
    });

    it("leave no gap at a corner that points into the room", () => {
        const around = wallPanels(FLOOR, roomNamed("annex")).filter(
            ({ from, to, bottom }) =>
                bottom === 0 &&
                Math.max(distanceBetween(from, { x: 9, z: 0 }), distanceBetween(to, { x: 9, z: 0 })) < 0.2,
        );
        expect(around.length).toBeGreaterThan(1);
        around.slice(1).forEach(({ from }, index) => expect(distanceBetween(from, around[index].to)).toBeCloseTo(0, 9));
    });

    it("show a building from outside on the far face of its walls", () => {
        const hall = roomNamed("hall");
        for (const { from, top } of outerWallPanels(FLOOR, hall)) {
            expect(Math.hypot(from.x, from.z)).toBeCloseTo(5 + WALL_RADIUS - 0.01, 6);
            expect(top).toBeGreaterThan(CEILING_HEIGHT);
        }
    });
});

describe("outdoor rooms", () => {
    it("have a hedge or fence only where no building stands", () => {
        for (const id of ["garden", "terrace"]) {
            const { panels, posts } = borderOf(FLOOR, roomNamed(id));
            const buildings = ["hall", "annex"].flatMap((other) => roomNamed(other).outline.sides);
            expect(panels.length).toBeGreaterThan(20);
            for (const { from, to, top } of panels) {
                const middle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
                expect(Math.min(...buildings.map((side) => nearestOn(side, middle).distance))).toBeGreaterThan(0.05);
                expect(top).toBe(ENCLOSURE_HEIGHTS[roomNamed(id).enclosure]);
            }
            expect(posts.length).toBeGreaterThan(4);
        }
    });

    it("stop a player at the hedge", () => {
        const { x } = moveOnFloor(FLOOR, { x: -11, z: -3 }, { x: -9, z: 0 });
        expect(x).toBeCloseTo(-12 + WALL_RADIUS + PLAYER_RADIUS, 4);
    });

    it("let a player tap the hedge, and see over it", () => {
        const from = { x: -9, z: -2.5 };
        const hedge = destinationOfTap(FLOOR, eyesOn(from, { x: -12, z: -2.5 }, 0.8), 0, 0)!;
        expect(hedge.point.x).toBeCloseTo(-12 + WALL_RADIUS + 1.2, 1);
        expect(destinationOfTap(FLOOR, eyesOn(from, { x: -12, z: -2.5 }, 1.61), 0, 0)).toBeNull();
        // A building beside the garden is still a wall, all the way up.
        const wall = destinationOfTap(FLOOR, eyesOn({ x: -6, z: -3 }, { x: -4, z: -3 }, 2), 0, 0)!;
        const reach = Math.min(...FLOOR.obstacles.map((obstacle) => clearanceFrom(wall.point, obstacle).distance));
        expect(reach).toBeGreaterThan(0);
        expect(outlineContains(roomNamed("garden").outline, wall.point)).toBe(true);
    });
});
