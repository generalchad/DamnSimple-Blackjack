import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { AMERICAN_TABLE, PoolTable } from "../../games/pool/rules/PoolTable";
import { FloorKit, SurfaceBatch, toScene } from "../floor/FloorKit";
import { box, cylinder, FELT_HEIGHT, FELT_LOOK, TableMaterials } from "../floor/RoundEndedTable";

/** From the edge of the bed to the outside of the table. */
export const RAIL_WIDTH = 0.16;
/** How deep a cushion is, and how far it stands above the bed. */
const CUSHION = 0.055;
const CUSHION_TOP = FELT_HEIGHT + 0.037;
const RAIL_TOP = FELT_HEIGHT + 0.045;
const SIGHT_SPACING = 1 / 8;

/** The cloth: a blue-green like a swimming pool in an American hall, and a deep green in a British pub. */
const CLOTHS = { american: "#137C7A", british: "#1F6B3C" };

/** Builds a pool table that stands on the floor, with its length along X. */
export function buildPoolTable(kit: FloorKit, table: PoolTable, { walnut, brass, leather }: TableMaterials): Mesh[] {
    const { length, width } = table;
    const isAmerican = table === AMERICAN_TABLE;
    const name = isAmerican ? "american" : "british";
    const color = CLOTHS[name];
    const cloth = kit.material(`poolCloth-${name}`, { color, ...FELT_LOOK });
    const cushion = kit.material(`poolCushion-${name}`, { color, glow: 0.32, shine: 0.05 });
    const hole = kit.material("poolPocket", { color: "#050708", glow: 1 });
    const ivory = kit.material("poolSights", { color: "#F3EAD0", glow: 0.5 });

    const [outerX, outerZ] = [length / 2 + RAIL_WIDTH, width / 2 + RAIL_WIDTH];
    const railZ = width / 2 + CUSHION + (RAIL_WIDTH - CUSHION) / 2;
    const railX = length / 2 + CUSHION + (RAIL_WIDTH - CUSHION) / 2;
    const rail = { bottom: TABLE_TOP_HEIGHT - 0.06, top: RAIL_TOP };
    const across = RAIL_WIDTH - CUSHION;
    const rails = [-1, 1].flatMap((side) => [
        box(kit, walnut, { width: outerX * 2, depth: across, ...rail }, 0, side * railZ),
        box(kit, walnut, { width: across, depth: width + CUSHION * 2, ...rail }, side * railX, 0),
    ]);
    const body = [
        box(kit, cloth, {
            width: length + CUSHION * 2,
            depth: width + CUSHION * 2,
            bottom: TABLE_TOP_HEIGHT,
            top: FELT_HEIGHT,
        }),
        box(kit, brass, { width: outerX * 2 + 0.01, depth: outerZ * 2 + 0.01, bottom: 0.77, top: 0.79 }),
        box(kit, walnut, { width: outerX * 2 - 0.1, depth: outerZ * 2 - 0.1, bottom: 0.58, top: 0.77 }),
    ];
    return [
        ...body,
        ...rails,
        layCushions(kit, table, cushion),
        ...pockets(kit, table, hole, leather),
        ...sights(kit, table, ivory, railZ, railX),
        ...legs(kit, table, isAmerican ? { wood: walnut, foot: brass } : { wood: walnut, foot: walnut }, isAmerican),
        layMarks(kit, table, ivory),
    ];
}

/** The slanted ends of the cushions come from the walls that the balls really meet. */
function layCushions(kit: FloorKit, { length, width, surface }: PoolTable, material: StandardMaterial): Mesh {
    const batch = new SurfaceBatch();
    const [endX, endZ] = [length / 2, width / 2];
    const isOnEdge = ({ x, z }: FlatVector): boolean => Math.abs(x) <= endX + 1e-6 && Math.abs(z) <= endZ + 1e-6;
    const noses = surface.walls.filter(({ from, to }) => isOnEdge(from) && isOnEdge(to));
    for (const { from, to } of noses) {
        const isLong = Math.abs(from.z - to.z) < 1e-6;
        const out = isLong ? { x: 0, z: Math.sign(from.z) } : { x: Math.sign(from.x), z: 0 };
        const jawAt = (corner: FlatVector): FlatVector => {
            const jaw = surface.walls.find(
                (wall) => !isOnEdge(wall.to) && wall.from.x === corner.x && wall.from.z === corner.z,
            );
            if (jaw === undefined) {
                return { x: corner.x + out.x * CUSHION, z: corner.z + out.z * CUSHION };
            }
            // Along the jaw as far as the back of the cushion.
            const [dx, dz] = [jaw.to.x - corner.x, jaw.to.z - corner.z];
            const share = CUSHION / Math.abs(dx * out.x + dz * out.z);
            return { x: corner.x + dx * share, z: corner.z + dz * share };
        };
        const corners = [from, to, jawAt(to), jawAt(from)];
        batch.addLevel(isCounterClockwise(corners) ? corners : [...corners].reverse(), CUSHION_TOP, 1);
        batch.addStrip(from, to, FELT_HEIGHT, CUSHION_TOP, { x: -out.x, z: -out.z });
        for (const [near, far] of [
            [to, corners[2]],
            [from, corners[3]],
        ]) {
            batch.addStrip(near, far, FELT_HEIGHT, CUSHION_TOP, { x: -out.x, z: -out.z });
        }
    }
    return kit.surface("poolCushions", batch, material);
}

function isCounterClockwise(corners: readonly FlatVector[]): boolean {
    return (
        corners.reduce((sum, { x, z }, index) => {
            const next = corners[(index + 1) % corners.length];
            return sum + x * next.z - next.x * z;
        }, 0) > 0
    );
}

function pockets(kit: FloorKit, { surface }: PoolTable, hole: StandardMaterial, rim: StandardMaterial): Mesh[] {
    return surface.pockets.flatMap(({ position: { x, z }, radius }) => [
        cylinder(kit, rim, { bottom: RAIL_TOP - 0.03, top: RAIL_TOP + 0.003, radius: radius + 0.016 }, x, z),
        cylinder(kit, hole, { bottom: RAIL_TOP - 0.02, top: RAIL_TOP + 0.005, radius: radius + 0.002 }, x, z),
    ]);
}

/** The little diamonds on the rails, which players count to aim off a cushion. */
function sights(
    kit: FloorKit,
    { length, width }: PoolTable,
    ivory: StandardMaterial,
    railZ: number,
    railX: number,
): Mesh[] {
    const sight = (x: number, z: number): Mesh => {
        const mesh = MeshBuilder.CreateDisc("part", { radius: toScene(0.009), tessellation: 4 }, kit.scene);
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(toScene(x), toScene(RAIL_TOP + 0.002), toScene(z));
        return kit.place(mesh, ivory);
    };
    const long = [1, 2, 3, 5, 6, 7].map((step) => (step * SIGHT_SPACING - 0.5) * length);
    const short = [1, 2, 3].map((step) => (step / 4 - 0.5) * width);
    return [-1, 1].flatMap((side) => [
        ...long.map((x) => sight(x, side * railZ)),
        ...short.map((z) => sight(side * railX, z)),
    ]);
}

/** Splayed legs with brass feet for the American table, and stout turned ones for the British. */
function legs(
    kit: FloorKit,
    { length, width }: PoolTable,
    { wood, foot }: { wood: StandardMaterial; foot: StandardMaterial },
    isSplayed: boolean,
): Mesh[] {
    return [-1, 1].flatMap((sideX) =>
        [-1, 1].flatMap((sideZ) => {
            const [x, z] = [sideX * (length / 2 - 0.12), sideZ * (width / 2 - 0.08)];
            if (!isSplayed) {
                return [
                    cylinder(kit, wood, { bottom: 0, top: 0.1, radius: 0.075, topRadius: 0.09 }, x, z),
                    cylinder(kit, wood, { bottom: 0.1, top: 0.45, radius: 0.05, topRadius: 0.085 }, x, z),
                    cylinder(kit, wood, { bottom: 0.45, top: 0.58, radius: 0.1 }, x, z),
                ];
            }
            const leg = cylinder(kit, wood, { bottom: 0.08, top: 0.6, radius: 0.045, topRadius: 0.1 }, x, z);
            leg.rotation.set(-sideZ * 0.16, 0, sideX * 0.16);
            const out = 0.07;
            return [
                leg,
                cylinder(
                    kit,
                    foot,
                    { bottom: 0, top: 0.1, radius: 0.04, topRadius: 0.048 },
                    x + sideX * out,
                    z + sideZ * out,
                ),
            ];
        }),
    );
}

/** The spot that balls are racked on, and the line that a break is played from behind. */
function layMarks(kit: FloorKit, { width, headLine, footSpot }: PoolTable, ivory: StandardMaterial): Mesh {
    const batch = new SurfaceBatch();
    const height = FELT_HEIGHT + 0.0012;
    const half = 0.0016;
    const oblong = (minX: number, maxX: number, minZ: number, maxZ: number): void =>
        batch.addLevel(
            [
                { x: minX, z: minZ },
                { x: maxX, z: minZ },
                { x: maxX, z: maxZ },
                { x: minX, z: maxZ },
            ],
            height,
            1,
        );
    oblong(headLine - half, headLine + half, -width / 2, width / 2);
    oblong(footSpot - 0.006, footSpot + 0.006, -0.006, 0.006);
    return kit.surface("poolMarks", batch, ivory);
}
