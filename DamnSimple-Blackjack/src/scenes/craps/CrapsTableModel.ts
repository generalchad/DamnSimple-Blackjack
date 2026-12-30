import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import { BET_CHIPS } from "../../ui/BetChips";
import { FloorKit, toScene } from "../floor/FloorKit";
import { cylinder, FELT_LOOK, roundEndedSlab, TableMaterials } from "../floor/RoundEndedTable";
import { CRAPS_PLACES, CrapsPlace } from "./CrapsPlaces";
import { CRAPS_SHAPE } from "./CrapsShape";

/** One bend of a moulding that goes round the table: how far out it is, and how high, in metres. */
type Bend = readonly [out: number, height: number];

const { reach, outer, inner, felt, rail } = CRAPS_SHAPE;
const WALL_TOP = rail - 0.03;

/** Every moulding goes from the outside over the top to the inside. The wooden body goes from the legs up to the rail. */
const BODY: readonly Bend[] = [
    [outer - 0.45, 0.55],
    [outer - 0.2, 0.555],
    [outer - 0.075, 0.585],
    [outer - 0.045, 0.62],
    [outer - 0.035, 0.87],
];
const BAND: readonly Bend[] = [
    [outer - 0.035, 0.87],
    [outer - 0.022, 0.875],
    [outer - 0.022, 0.895],
    [outer - 0.03, 0.9],
];
/** The padded rail that everybody leans on, and the lip on the other side of the chips. */
const RAIL: readonly Bend[] = [
    [outer - 0.03, 0.9],
    [outer - 0.008, 0.915],
    [outer, 0.945],
    [outer - 0.006, 0.975],
    [outer - 0.024, 0.994],
    [outer - 0.045, rail],
    [outer - 0.058, 0.996],
    [outer - 0.064, 0.985],
];
const LIP: readonly Bend[] = [
    [inner + 0.036, 0.985],
    [inner + 0.03, 0.996],
    [inner + 0.018, rail],
    [inner + 0.006, 0.992],
    [inner, WALL_TOP],
];
/** The groove that chips stand in on their edges. */
const GROOVE: readonly Bend[] = [
    [outer - 0.064, 0.985],
    [outer - 0.068, 0.962],
    [inner + 0.04, 0.962],
    [inner + 0.036, 0.985],
];
/** What the dice bounce off. */
const WALL: readonly Bend[] = [
    [inner, WALL_TOP],
    [inner, felt - 0.005],
];

const END_SEGMENTS = 32;

/** Runs a moulding round the table. Its texture repeats in metres, along the table and across the moulding. */
function moulding(kit: FloorKit, material: StandardMaterial, bends: readonly Bend[]): Mesh {
    const steps = bends.slice(1).map(([out, height], index) => {
        const [x, y] = [out - bends[index][0], height - bends[index][1]];
        const length = Math.hypot(x, y);
        return { length, normal: [y / length, -x / length] as const };
    });
    const profile = bends.map(([out, height], index) => {
        const [before, after] = [steps[index - 1] ?? steps[index], steps[index] ?? steps[index - 1]];
        const [x, y] = [before.normal[0] + after.normal[0], before.normal[1] + after.normal[1]];
        const length = Math.hypot(x, y) || 1;
        const across = steps.slice(0, index).reduce((sum, step) => sum + step.length, 0);
        return { out, height, normal: [x / length, y / length] as const, across };
    });
    const corners = Array.from({ length: 2 * (END_SEGMENTS + 1) + 1 }, (_, corner) => {
        const at = corner % (2 * (END_SEGMENTS + 1));
        const isLeftEnd = at <= END_SEGMENTS;
        const angle = -Math.PI / 2 + (Math.PI * (at - (isLeftEnd ? 0 : 1))) / END_SEGMENTS;
        // Half way round, and once at the very end, it has gone along a straight side.
        const straight = (corner > END_SEGMENTS ? 1 : 0) + (corner > 2 * END_SEGMENTS + 1 ? 1 : 0);
        const turned = corner > 2 * END_SEGMENTS + 1 ? 2 * Math.PI : angle + Math.PI / 2;
        return {
            x: Math.cos(angle),
            z: Math.sin(angle),
            end: isLeftEnd ? reach : -reach,
            along: turned * inner + straight * 2 * reach,
        };
    });
    const data = new VertexData();
    const [positions, normals, uvs, indices]: number[][] = [[], [], [], []];
    corners.forEach(({ x, z, end, along }, corner) => {
        profile.forEach(({ out, height, normal, across }, bend) => {
            positions.push(toScene(end + x * out), toScene(height), toScene(z * out));
            normals.push(x * normal[0], normal[1], z * normal[0]);
            uvs.push(along, across);
            if (corner > 0 && bend > 0) {
                const at = corner * profile.length + bend;
                const back = at - profile.length;
                indices.push(back - 1, back, at, back - 1, at, at - 1);
            }
        });
    });
    Object.assign(data, { positions, normals, uvs, indices });
    const mesh = new Mesh("part", kit.scene);
    data.applyToMesh(mesh);
    return kit.place(mesh, material);
}

const RUBBER_PIXELS = 128;
/** Rows of small pyramids are this wide, so that the dice bounce every which way. */
const PYRAMIDS_PER_METRE = 14;

/** Rubber pyramids, each lit from above. */
function paintRubber(ctx: CanvasRenderingContext2D): void {
    const size = RUBBER_PIXELS;
    const middle = size / 2;
    const sides = [
        { color: "#2E8066", from: [0, 0], to: [size, 0] },
        { color: "#1B5644", from: [size, 0], to: [size, size] },
        { color: "#0E3329", from: [size, size], to: [0, size] },
        { color: "#1F6350", from: [0, size], to: [0, 0] },
    ];
    for (const { color, from, to } of sides) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(from[0], from[1]);
        ctx.lineTo(to[0], to[1]);
        ctx.lineTo(middle, middle);
        ctx.fill();
    }
}

/** The table with its walls, rail and legs, standing on the floor. The first player is on its +Z side. */
export function buildCrapsTable(kit: FloorKit, { walnut, brass, leather }: TableMaterials): Mesh[] {
    const { model } = STATION_KINDS.craps;
    if (model.type !== "craps-table") {
        throw new Error("Craps is played at a table of its own.");
    }
    const texture = kit.texture("crapsRubber", RUBBER_PIXELS, RUBBER_PIXELS, paintRubber);
    const rubber = kit.material("crapsRubber", { texture, glow: 0.35, shine: 0.1 });
    const wall = moulding(kit, rubber, WALL);
    const uvs = wall.getVerticesData("uv");
    if (uvs !== null) {
        wall.setVerticesData(
            "uv",
            uvs.map((value) => value * PYRAMIDS_PER_METRE),
        );
    }
    const legs = [-0.72, 0, 0.72].flatMap((x) => [
        cylinder(kit, walnut, { bottom: 0.05, top: 0.36, radius: 0.15, topRadius: 0.11 }, x),
        cylinder(kit, walnut, { bottom: 0.36, top: 0.56, radius: 0.11, topRadius: 0.3 }, x),
        cylinder(kit, brass, { bottom: 0, top: 0.05, radius: 0.3, topRadius: 0.26 }, x),
    ]);
    return [
        ...legs,
        moulding(kit, walnut, BODY),
        moulding(kit, brass, BAND),
        moulding(kit, leather, RAIL),
        moulding(kit, walnut, GROOVE),
        moulding(kit, leather, LIP),
        wall,
        roundEndedSlab(kit, kit.material("crapsFelt", { color: model.felt, ...FELT_LOOK }), reach, {
            radius: inner,
            bottom: felt - 0.01,
            top: felt,
        }),
    ];
}

const RAIL_CHIP = { radius: 0.031, pitch: 0.0085 };
/** The chips before each place: how many of each value, and how far to the right of the player they start. */
const RACKS = [
    { chip: 0, count: 14, right: 0.3 },
    { chip: 1, count: 10, right: 0.17 },
    { chip: 2, count: 6, right: -0.34 },
];
const EDGE_PIXELS = 64;

/**
 * Chips that stand in the rail before every place. They only show where people play, and nobody bets with them.
 */
export function buildRailChips(kit: FloorKit): Mesh {
    const texture = kit.texture("railChips", EDGE_PIXELS, EDGE_PIXELS * RACKS.length, (ctx) => {
        RACKS.forEach(({ chip }, row) => {
            const { face, trim } = BET_CHIPS[chip];
            ctx.fillStyle = face;
            ctx.fillRect(0, row * EDGE_PIXELS, EDGE_PIXELS, EDGE_PIXELS);
            ctx.fillStyle = trim;
            for (const at of [0, 1, 2, 3, 4, 5]) {
                ctx.fillRect(((at + 0.3) * EDGE_PIXELS) / 6, row * EDGE_PIXELS, (0.4 * EDGE_PIXELS) / 6, EDGE_PIXELS);
            }
        });
    });
    const chips = CRAPS_PLACES.flatMap((place) =>
        RACKS.flatMap(({ count, right }, row) =>
            Array.from({ length: count }, (_, index) => standInRail(kit, place, right - index * RAIL_CHIP.pitch, row)),
        ),
    );
    const merged = Mesh.MergeMeshes(chips, true, true);
    if (merged === null) {
        throw new Error("Could not join the chips in the rail.");
    }
    kit.own(merged);
    return kit.place(merged, kit.material("railChips", { texture, glow: 0.2, shine: 0.1 }));
}

/** @param right How far to the right of the player it stands, in metres. */
function standInRail(kit: FloorKit, { place, heading }: CrapsPlace, right: number, row: number): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
        "railChip",
        { diameter: toScene(RAIL_CHIP.radius * 2), height: toScene(RAIL_CHIP.pitch * 0.9), tessellation: 18 },
        kit.scene,
    );
    const uvs = mesh.getVerticesData("uv") ?? [];
    mesh.setVerticesData(
        "uv",
        // Each value has its own row of the picture, and the rows count from the top.
        uvs.map((value, at) => (at % 2 === 0 ? value : (RACKS.length - 1 - row + 0.1 + value * 0.8) / RACKS.length)),
    );
    const middle = (outer - 0.064 + inner + 0.036) / 2;
    const isAtEnd = heading !== Math.PI;
    // On a round end the rail turns with every step to the side.
    const turn = heading - Math.PI - (isAtEnd ? right / middle : 0);
    const straight = isAtEnd ? -reach : place.x - right;
    mesh.rotation.set(0, turn, Math.PI / 2);
    mesh.position.set(
        toScene(straight + Math.sin(turn) * middle),
        toScene(0.962 + RAIL_CHIP.radius),
        toScene(Math.cos(turn) * middle),
    );
    return mesh;
}
