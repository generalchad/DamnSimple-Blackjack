import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CAR_CORNER, carCorners } from "../../casino/floor/CarPanel";
import { distanceBetween, FloorPoint } from "../../casino/floor/FloorGeometry";
import { FloorLayout, FloorRoom, WALL_RADIUS } from "../../casino/floor/FloorLayout";
import { insetPoints, outlinePoints } from "../../casino/floor/FloorOutline";
import { doorwaySides } from "../../casino/floor/FloorSurfaces";
import { FloorKit, SurfaceBatch } from "./FloorKit";

/** One bend after another of a moulding: how far in from the edge, and how far below the ceiling, in metres. */
type Profile = readonly (readonly [inward: number, down: number])[];

/** Where the walls meet the ceiling: a cove between two steps. */
const CORNICE: Profile = [
    [0, 0.17],
    [0.025, 0.17],
    [0.025, 0.15],
    [0.04, 0.14],
    [0.05, 0.11],
    [0.075, 0.08],
    [0.11, 0.065],
    [0.125, 0.06],
    [0.125, 0.045],
    [0.15, 0.045],
];
/** The edge of a deep panel, from the beams up to its ground. */
const COFFER: Profile = [
    [0, 0.045],
    [0.012, 0.045],
    [0.02, 0.035],
    [0.045, 0.03],
    [0.06, 0.015],
    [0.06, 0],
];
const BEAM = { width: 0.16, below: 0.045 };
const COFFERS_ACROSS = 3;
/** A gold line inside each panel. */
const BEAD: Profile = [
    [0.095, 0],
    [0.1, 0.008],
    [0.11, 0.008],
    [0.115, 0],
];
/** A round medallion of plaster in the middle of a panel, from its rim to its heart. */
const MEDALLION = { radius: 0.17, heart: 0.045 };
const MEDALLION_RINGS: Profile = [
    [0, 0],
    [0.008, 0.016],
    [0.03, 0.02],
    [0.042, 0.008],
    [0.085, 0.012],
    [0.093, 0.026],
    [0.108, 0.03],
    [0.118, 0.02],
    [0.125, 0.034],
];
const LAMP = { radius: 0.27, down: 0.03, rim: 0.035 };

const RAIL = { height: 0.92, out: 0.075, radius: 0.019, bracket: 0.011, fromCorner: 0.16, fromPanel: 0.62, apart: 0.9 };
/** The gold lines let into the carpet, by how far they are from the walls. */
const INLAY = [
    { from: 0.24, to: 0.265 },
    { from: 0.3, to: 0.31 },
];
const INLAY_HEIGHT = 0.004;
const BEADS_ON_CORNER = 0.016;

const circle = ({ x, z }: FloorPoint, radius: number, sides = 32): FloorPoint[] =>
    Array.from({ length: sides }, (_, index) => {
        const angle = (index / sides) * Math.PI * 2;
        return { x: x + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius };
    });

const rectangle = (minX: number, minZ: number, maxX: number, maxZ: number): FloorPoint[] => [
    { x: minX, z: minZ },
    { x: maxX, z: minZ },
    { x: maxX, z: maxZ },
    { x: minX, z: maxZ },
];

/** What makes a room an elevator car: a moulded ceiling with a lamp, a handrail, and gold lines in the carpet. */
export function dressCar(kit: FloorKit, layout: FloorLayout, room: FloorRoom): Mesh[] {
    const { height, look } = room;
    const walls = insetPoints(outlinePoints(room.outline), WALL_RADIUS);
    const plaster = new SurfaceBatch();
    const brass = new SurfaceBatch();
    const glass = new SurfaceBatch();
    const hang = (batch: SurfaceBatch, corners: readonly FloorPoint[], profile: Profile): void =>
        batch.addMoulding(
            corners,
            profile.map(([inward, down]) => [inward, height - down]),
        );

    hang(plaster, walls, CORNICE);
    const middle = addCoffers(plaster, brass, outlinePoints(room.outline), height, hang);
    glass.addLevel(circle(middle, LAMP.radius), height - LAMP.down, -1);
    hang(brass, circle(middle, LAMP.radius + LAMP.rim), [
        [0, 0],
        [0, LAMP.down],
        [0.012, LAMP.down + 0.014],
        [LAMP.rim, LAMP.down + 0.004],
    ]);

    for (const { from, to } of INLAY) {
        brass.addMoulding(walls, [
            [to, INLAY_HEIGHT],
            [from, INLAY_HEIGHT],
        ]);
    }
    addHandrail(brass, layout, room, walls);
    const door = doorwaySides(layout).find((side) => side.room === room);
    if (door !== undefined) {
        for (const { centre, facing, right } of carCorners(door)) {
            const at = (side: number, out = 0): FloorPoint => ({
                x: centre.x + right.x * side * (CAR_CORNER.width / 2) + facing.x * out,
                z: centre.z + right.z * side * (CAR_CORNER.width / 2) + facing.z * out,
            });
            brass.addStrip(at(-1), at(1), 0, height, facing);
            for (const side of [-0.96, 0.96]) {
                brass.addTube({ ...at(side), y: 0 }, { ...at(side), y: height }, BEADS_ON_CORNER);
            }
        }
    }
    return [
        kit.surface(
            "carMouldings",
            plaster,
            kit.material("carMouldings", { color: look.ceiling, glow: 0.42, shine: 0.08 }),
        ),
        kit.surface("carBrass", brass, kit.polished("carBrass", { color: look.ceilingMotif, glow: 0.3, shine: 0.7 })),
        kit.surface("carLamp", glass, kit.material("carLamp", { color: "#FFF3D6", glow: 1 })),
    ];
}

/** How far this way the first of the walls is that stand across it. */
function nearestWall(walls: readonly FloorPoint[], way: FloorPoint): number {
    const across = walls
        .map((from, index) => [from, walls[(index + 1) % walls.length]] as const)
        // The inside is on their left.
        .filter(([from, to]) => (to.z - from.z) * way.x - (to.x - from.x) * way.z > 0.7 * distanceBetween(from, to));
    return Math.min(...across.flat().map(({ x, z }) => x * way.x + z * way.z));
}

/** Beams across the ceiling both ways, with a deep panel in each space between them. Returns the middle. */
function addCoffers(
    plaster: SurfaceBatch,
    brass: SurfaceBatch,
    outline: readonly FloorPoint[],
    height: number,
    hang: (batch: SurfaceBatch, corners: readonly FloorPoint[], profile: Profile) => void,
): FloorPoint {
    // The largest rectangle inside the cornice, because one wall may curve.
    const inset = WALL_RADIUS + CORNICE[CORNICE.length - 1][0];
    const reach = (x: number, z: number): number => nearestWall(outline, { x, z }) - inset;
    const [minX, maxX, minZ, maxZ] = [-reach(-1, 0), reach(1, 0), -reach(0, -1), reach(0, 1)];
    const farthest = Math.max(...outline.map(({ z }) => z)) - inset;
    const under = height - BEAM.below;
    const size = {
        x: (maxX - minX - BEAM.width * (COFFERS_ACROSS + 1)) / COFFERS_ACROSS,
        z: (maxZ - minZ - BEAM.width * (COFFERS_ACROSS + 1)) / COFFERS_ACROSS,
    };
    for (let line = 0; line <= COFFERS_ACROSS; line++) {
        const z = minZ + line * (size.z + BEAM.width);
        // The last beam also fills the space up to a wall that curves away.
        const end = line === COFFERS_ACROSS ? farthest : z + BEAM.width;
        plaster.addLevel(rectangle(minX, z, maxX, end), under, -1);
        for (let row = 0; row < COFFERS_ACROSS; row++) {
            const x = minX + line * (size.x + BEAM.width);
            const start = minZ + BEAM.width + row * (size.z + BEAM.width);
            plaster.addLevel(rectangle(x, start, x + BEAM.width, start + size.z), under, -1);
        }
    }
    for (let column = 0; column < COFFERS_ACROSS; column++) {
        for (let row = 0; row < COFFERS_ACROSS; row++) {
            const x = minX + BEAM.width + column * (size.x + BEAM.width);
            const z = minZ + BEAM.width + row * (size.z + BEAM.width);
            const edge = rectangle(x, z, x + size.x, z + size.z);
            hang(plaster, edge, COFFER);
            hang(brass, edge, BEAD);
            const isMiddle = column === (COFFERS_ACROSS - 1) / 2 && row === (COFFERS_ACROSS - 1) / 2;
            if (!isMiddle) {
                const centre = { x: x + size.x / 2, z: z + size.z / 2 };
                hang(plaster, circle(centre, MEDALLION.radius), MEDALLION_RINGS);
                plaster.addLevel(circle(centre, MEDALLION.heart), height - 0.034, -1);
            }
        }
    }
    return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/** Along every wall without a doorway. */
function addHandrail(brass: SurfaceBatch, layout: FloorLayout, room: FloorRoom, walls: readonly FloorPoint[]): void {
    const doors = doorwaySides(layout).filter((side) => side.room === room);
    const sides = walls.map((from, index) => {
        const to = walls[(index + 1) % walls.length];
        const length = distanceBetween(from, to);
        const way = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
        const inward = { x: -way.z, z: way.x };
        const hasDoor = doors.some(({ facing }) => facing.x * inward.x + facing.z * inward.z > 0.7);
        return { from, length, way, inward, hasDoor };
    });
    sides.forEach(({ from, length, way, inward, hasDoor }, index) => {
        if (hasDoor || length < 1) {
            return;
        }
        const at = (along: number, out: number, y: number = RAIL.height) => ({
            x: from.x + way.x * along + inward.x * out,
            y,
            z: from.z + way.z * along + inward.z * out,
        });
        // The brass corners beside the doors stay clear, so that the rail does not cross the buttons.
        const clearOf = (next: { hasDoor: boolean }): number => (next.hasDoor ? RAIL.fromPanel : RAIL.fromCorner);
        const start = clearOf(sides[(index + sides.length - 1) % sides.length]);
        const end = length - clearOf(sides[(index + 1) % sides.length]);
        // It turns back into the wall at both ends.
        brass.addTube(at(start, RAIL.out), at(end, RAIL.out), RAIL.radius);
        const count = Math.ceil((end - start) / RAIL.apart);
        for (let bracket = 0; bracket <= count; bracket++) {
            const along = start + ((end - start) * bracket) / count;
            brass.addTube(at(along, 0), at(along, RAIL.out), RAIL.bracket);
        }
        for (const along of [start, end]) {
            brass.addTube(at(along, 0), at(along, RAIL.out + RAIL.radius * 0.6), RAIL.radius);
        }
    });
}
