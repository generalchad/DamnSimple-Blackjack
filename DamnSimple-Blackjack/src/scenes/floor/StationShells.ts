import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { distanceBetween } from "../../casino/floor/FloorGeometry";
import { FloorLayout, FloorStation } from "../../casino/floor/FloorLayout";
import { STATION_KINDS, StationKindId } from "../../casino/floor/StationKinds";
import { stationName } from "../../casino/floor/StationNames";
import { CABINET_HEIGHT, CEILING_HEIGHT, isOutdoors, stoolPlaces } from "../../casino/floor/FloorSurfaces";
import { placeTable, TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import { SPOT_COUNT } from "../../Constants";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { TableModel } from "../components/TableModel";
import { createWalnutTexture } from "../components/WalnutTexture";
import { FLOOR_LAYER } from "../SceneLayers";
import { FloorKit, paintSoftSpot, toScene } from "./FloorKit";
import { BULB_ROW_LENGTH, paintNeon } from "./NeonSigns";

interface ShellMaterials {
    readonly walnut: StandardMaterial;
    readonly brass: StandardMaterial;
    readonly leather: StandardMaterial;
    readonly bulbs: StandardMaterial;
}

/** Builds a station's meshes round the origin, standing on the floor with the player on the +Z side. */
function buildModel(kit: FloorKit, station: FloorStation, materials: ShellMaterials): Mesh[] {
    const { model } = STATION_KINDS[station.kind];
    switch (model.type) {
        case "concierge-desk":
            return buildConcierge(kit, station, materials);
        case "blackjack-table":
            return buildBlackjackTable(kit);
        case "round-ended-table":
            return buildRoundEndedTable(kit, station, materials, model.felt);
        case "slot-machine":
            return buildCabinet(kit, station, materials, model.color);
    }
}

/** The table itself, or the lamp, its light and the stools, which would be in the way of a player looking down. */
type StandInPart = "table" | "surroundings";

interface MeshCopy {
    readonly part: StandInPart;
    readonly mesh: Mesh;
    readonly index: number;
    readonly place: Matrix;
}

interface StationSpot {
    readonly stationId: string;
    readonly x: number;
    readonly z: number;
    readonly turn?: number;
}

const NOWHERE = Matrix.Zero();

function spotOf(station: FloorStation): StationSpot {
    return { stationId: station.id, ...station.centre, turn: placeTable(station).rotationY };
}

/** The still models that stand where real tables go, with their lamps and stools. */
export class StandIns {
    private readonly copies = new Map<string, MeshCopy[]>();

    public clear(): void {
        this.copies.clear();
    }

    /** Draws a mesh at each spot, and remembers which station the spot belongs to. */
    public add(kit: FloorKit, part: StandInPart, mesh: Mesh, spots: readonly StationSpot[]): void {
        kit.repeat(mesh, spots).forEach((place, index) => {
            const { stationId } = spots[index];
            this.copies.set(stationId, [...(this.copies.get(stationId) ?? []), { part, mesh, index, place }]);
        });
    }

    /** Clears part of one station away while the real table is there, or puts it back. */
    public setShown(stationId: string, part: StandInPart, isShown: boolean): void {
        for (const copy of this.copies.get(stationId) ?? []) {
            if (copy.part === part) {
                copy.mesh.thinInstanceSetMatrixAt(copy.index, isShown ? copy.place : NOWHERE);
            }
        }
    }
}

/** One mesh that is drawn at many spots, and how to find those. */
interface Repeated {
    readonly mesh: Mesh;
    /** What it is a part of. Null for what stays while someone sits at the table. */
    readonly part: StandInPart | null;
    readonly spotsIn: (layout: FloorLayout) => StationSpot[];
}

/**
 * Stands a still model of every station on the floor, with its stools, lamp and shadow. The models are made
 * once and only move after that, so that the map editor can show a table while it is dragged.
 */
export class StationShells {
    public readonly standIns = new StandIns();
    private readonly materials: ShellMaterials;
    private readonly stools: readonly Repeated[];
    private readonly lampsAndShadows: readonly Repeated[];
    private readonly models = new Map<StationKindId, readonly Mesh[]>();

    constructor(
        private readonly kit: FloorKit,
        bulbs: DynamicTexture,
    ) {
        const grain = kit.painted("stationWalnut", () => createWalnutTexture(kit.scene, "stationWalnut"));
        this.materials = {
            walnut: kit.material("stationWalnut", { texture: grain, glow: 0.1, shine: 0.3 }),
            brass: kit.material("stationBrass", { color: Theme.color.brass, glow: 0.15, shine: 0.8 }),
            leather: kit.material("stationLeather", { color: Theme.color.rail, glow: 0.4, shine: 1 }),
            bulbs: kit.material("stationBulbs", { texture: bulbs, glow: 1 }),
        };
        this.stools = buildStools(kit, this.materials);
        this.lampsAndShadows = buildLampsAndShadows(kit, this.materials);
    }

    /** What needs light. */
    public get lit(): Mesh[] {
        return [...[...this.models.values()].flat(), ...this.stools.map(({ mesh }) => mesh)];
    }

    public show(layout: FloorLayout): void {
        this.standIns.clear();
        for (const station of layout.stations) {
            if (!this.models.has(station.kind)) {
                this.models.set(station.kind, mergeByMaterial(this.kit, buildModel(this.kit, station, this.materials)));
            }
        }
        for (const [kind, meshes] of this.models) {
            const spots = layout.stations.filter((station) => station.kind === kind).map(spotOf);
            meshes.forEach((mesh) => this.standIns.add(this.kit, "table", mesh, spots));
        }
        for (const { mesh, part, spotsIn } of [...this.stools, ...this.lampsAndShadows]) {
            if (part === null) {
                this.kit.repeat(mesh, spotsIn(layout));
            } else {
                this.standIns.add(this.kit, part, mesh, spotsIn(layout));
            }
        }
    }
}

/** Joins meshes that share a material, so that a whole table draws in a handful of calls. */
function mergeByMaterial(kit: FloorKit, meshes: readonly Mesh[]): Mesh[] {
    const groups = new Map<Material | null, Mesh[]>();
    for (const mesh of meshes) {
        groups.set(mesh.material, [...(groups.get(mesh.material) ?? []), mesh]);
    }
    return [...groups.values()].map((group) => {
        const merged = Mesh.MergeMeshes(group, true, true);
        if (merged === null) {
            throw new Error("Could not join the parts of a station.");
        }
        merged.isPickable = false;
        merged.layerMask = FLOOR_LAYER;
        // It hangs from nothing, so removing the floor's root would miss it.
        return kit.own(merged);
    });
}

function cylinder(
    kit: FloorKit,
    material: StandardMaterial,
    size: { bottom: number; top: number; radius: number; topRadius?: number },
    x = 0,
    z = 0,
): Mesh {
    const { bottom, top, radius, topRadius = radius } = size;
    const mesh = MeshBuilder.CreateCylinder(
        "part",
        {
            height: toScene(top - bottom),
            diameterBottom: toScene(radius * 2),
            diameterTop: toScene(topRadius * 2),
            tessellation: 40,
        },
        kit.scene,
    );
    mesh.position.set(toScene(x), toScene((bottom + top) / 2), toScene(z));
    return kit.place(mesh, material);
}

function box(
    kit: FloorKit,
    material: StandardMaterial,
    size: { width: number; depth: number; bottom: number; top: number },
    x = 0,
    z = 0,
): Mesh {
    const { width, depth, bottom, top } = size;
    const mesh = MeshBuilder.CreateBox(
        "part",
        { width: toScene(width), height: toScene(top - bottom), depth: toScene(depth) },
        kit.scene,
    );
    mesh.position.set(toScene(x), toScene((bottom + top) / 2), toScene(z));
    return kit.place(mesh, material);
}

/** The table players sit down at, so that sitting down does not change what it looks like. */
function buildBlackjackTable(kit: FloorKit): Mesh[] {
    const top = kit.own(new TransformNode("blackjackShell", kit.scene));
    top.position.y = toScene(TABLE_TOP_HEIGHT);
    const model = kit.own(new TableModel(top, SPOT_COUNT, -toScene(TABLE_TOP_HEIGHT)));
    return model.meshes;
}

/** A slab with rounded ends, `reach` from its middle to where each end starts to curve. */
function roundEndedSlab(
    kit: FloorKit,
    material: StandardMaterial,
    reach: number,
    size: { radius: number; bottom: number; top: number },
): Mesh[] {
    return [
        box(kit, material, { ...size, width: reach * 2, depth: size.radius * 2 }),
        cylinder(kit, material, size, -reach),
        cylinder(kit, material, size, reach),
    ];
}

function buildRoundEndedTable(kit: FloorKit, station: FloorStation, materials: ShellMaterials, color: string): Mesh[] {
    const { footprint, kind } = station;
    if (footprint.kind !== "capsule") {
        throw new Error(`${station.id} is not a table.`);
    }
    const reach = distanceBetween(footprint.from, footprint.to) / 2;
    const { radius } = footprint;
    const felt = kit.material(`felt-${kind}`, { color, glow: 0.15, shine: 0.05 });
    const top = TABLE_TOP_HEIGHT;
    const posts = [-reach * 0.75, reach * 0.75].flatMap((x) => [
        cylinder(kit, materials.walnut, { bottom: 0.05, top: 0.45, radius: 0.13, topRadius: 0.1 }, x),
        cylinder(kit, materials.walnut, { bottom: 0.45, top: top - 0.2, radius: 0.1, topRadius: 0.28 }, x),
        cylinder(kit, materials.brass, { bottom: 0, top: 0.05, radius: 0.32, topRadius: 0.28 }, x),
    ]);
    return [
        ...posts,
        ...roundEndedSlab(kit, materials.walnut, reach, { radius: radius - 0.06, bottom: top - 0.22, top: top - 0.07 }),
        ...roundEndedSlab(kit, materials.brass, reach, { radius: radius - 0.03, bottom: top - 0.07, top: top - 0.05 }),
        ...roundEndedSlab(kit, materials.leather, reach, { radius, bottom: top - 0.05, top: top + 0.03 }),
        ...roundEndedSlab(kit, felt, reach, { radius: radius - 0.14, bottom: top, top: top + 0.035 }),
    ];
}

const CABINET_TRIM = 0.05;
const CABINET = { width: 0.72, depth: 0.62, height: CABINET_HEIGHT - CABINET_TRIM };

function paintCabinetFront(ctx: CanvasRenderingContext2D, width: number, height: number, name: string, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = Theme.color.page;
    ctx.fillRect(width * 0.06, height * 0.03, width * 0.88, height * 0.2);
    paintNeon(ctx, name, Theme.color.neon, { x: width / 2, y: height * 0.13, maxWidth: width * 0.75, size: 130 });

    const reelTop = height * 0.32;
    const reelHeight = height * 0.24;
    ctx.fillStyle = Theme.color.brass;
    ctx.fillRect(width * 0.06, reelTop - 18, width * 0.88, reelHeight + 36);
    ["7", "★", "7"].forEach((symbol, reel) => {
        const left = width * (0.1 + reel * 0.275);
        ctx.fillStyle = Theme.color.signFace;
        ctx.fillRect(left, reelTop, width * 0.25, reelHeight);
        if (symbol === "★") {
            paintStarburst(ctx, left + width * 0.125, reelTop + reelHeight / 2, 60, 18, 8, Theme.color.signBlue);
        } else {
            ctx.fillStyle = Theme.color.signRed;
            ctx.font = `150px ${Theme.displayFontFamily}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(symbol, left + width * 0.125, reelTop + reelHeight / 2);
        }
    });
    paintStarburst(ctx, width / 2, height * 0.8, 120, 26, 8, Theme.color.mustard);
}

function buildCabinet(kit: FloorKit, station: FloorStation, materials: ShellMaterials, color: string): Mesh[] {
    const name = stationName(station);
    const { width, depth, height } = CABINET;
    const front = kit.texture(`cabinet-${name}`, 512, 1024, (ctx) => paintCabinetFront(ctx, 512, 1024, name, color));
    const body = kit.material(`cabinet-${name}`, { color, glow: 0.12, shine: 0.6 });
    const face = kit.place(
        MeshBuilder.CreatePlane("part", { width: toScene(width - 0.06), height: toScene(height - 0.3) }, kit.scene),
        kit.material(`cabinetFront-${name}`, { texture: front, glow: 0.8 }),
    );
    face.position.set(0, toScene(0.22 + (height - 0.3) / 2), toScene(depth / 2 + 0.005));
    face.rotation.y = Math.PI;
    return [
        box(kit, body, { width, depth, bottom: 0.12, top: height }),
        box(kit, materials.brass, { width: width + 0.04, depth: depth + 0.04, bottom: 0, top: 0.12 }),
        box(kit, materials.brass, { width: width + 0.04, depth: depth + 0.04, bottom: height, top: CABINET_HEIGHT }),
        box(kit, materials.brass, { width: width - 0.04, depth: 0.16, bottom: 0.78, top: 0.82 }, 0, depth / 2 + 0.08),
        face,
    ];
}

const COUNTER_HEIGHT = 1.08;
const CANOPY = { bottom: 2.45, top: 3.15, radius: 1.3 };

/** The round desk in the middle of the Rotunda, under a lit canopy that can be read from every doorway. */
function buildConcierge(kit: FloorKit, { footprint }: FloorStation, materials: ShellMaterials): Mesh[] {
    const radius = footprint.kind === "capsule" ? footprint.radius : 1;
    const [width, height] = [4096, 384];
    const words = kit.texture("conciergeCanopy", width, height, (ctx) => {
        ctx.fillStyle = Theme.color.page;
        ctx.fillRect(0, 0, width, height);
        const labels = ["Concierge", "Cashier", "Concierge", "Cashier"];
        labels.forEach((label, index) => {
            const x = ((index + 0.5) * width) / labels.length;
            const color = index % 2 === 0 ? Theme.color.accent : Theme.color.neon;
            paintNeon(ctx, label, color, { x, y: height / 2, maxWidth: 700, size: 230 });
            paintStarburst(ctx, x + width / labels.length / 2, height / 2, 80, 16, 8, Theme.color.mustard);
        });
    });
    const canopyFace = kit.material("conciergeCanopy", { texture: words, glow: 1 });
    const band = (material: StandardMaterial, bottom: number, top: number, out: number, uRepeats: number): Mesh => {
        const mesh = MeshBuilder.CreateCylinder(
            "part",
            {
                height: toScene(top - bottom),
                diameter: toScene((CANOPY.radius + out) * 2),
                tessellation: 64,
                cap: Mesh.NO_CAP,
            },
            kit.scene,
        );
        const uvs = mesh.getVerticesData("uv");
        if (uvs !== null) {
            mesh.setVerticesData(
                "uv",
                // Seen from outside, a cylinder's texture runs right to left.
                uvs.map((value, index) => (index % 2 === 0 ? -value * uRepeats : value)),
            );
        }
        mesh.position.y = toScene((bottom + top) / 2);
        return kit.place(mesh, material);
    };
    // Whole repeats, so the row of bulbs meets itself.
    const bulbRows = Math.round((2 * Math.PI * CANOPY.radius) / BULB_ROW_LENGTH) * BULB_ROW_LENGTH;
    return [
        cylinder(kit, materials.walnut, { bottom: 0.1, top: COUNTER_HEIGHT - 0.08, radius: radius - 0.1 }),
        cylinder(kit, materials.brass, { bottom: 0, top: 0.1, radius: radius - 0.05 }),
        cylinder(kit, materials.brass, { bottom: COUNTER_HEIGHT - 0.08, top: COUNTER_HEIGHT, radius }),
        cylinder(kit, materials.leather, { bottom: COUNTER_HEIGHT, top: COUNTER_HEIGHT + 0.01, radius: radius - 0.08 }),
        cylinder(kit, materials.walnut, { bottom: COUNTER_HEIGHT, top: CANOPY.bottom, radius: 0.42 }),
        cylinder(kit, materials.brass, { bottom: 1.6, top: 1.66, radius: 0.45 }),
        cylinder(kit, materials.walnut, { ...CANOPY, radius: CANOPY.radius - 0.02 }),
        cylinder(kit, materials.brass, { bottom: CANOPY.top, top: CEILING_HEIGHT, radius: 0.5, topRadius: 0.9 }),
        band(canopyFace, CANOPY.bottom, CANOPY.top, 0, 1),
        band(materials.bulbs, CANOPY.top, CANOPY.top + 0.1, 0.02, bulbRows),
        band(materials.bulbs, CANOPY.bottom - 0.1, CANOPY.bottom, 0.02, bulbRows),
    ];
}

function buildStools(kit: FloorKit, materials: ShellMaterials): Repeated[] {
    const seat = kit.material("stoolSeat", { color: Theme.color.signRed, glow: 0.15, shine: 0.5 });
    const meshes = mergeByMaterial(kit, [
        cylinder(kit, seat, { bottom: 0.6, top: 0.69, radius: 0.19 }),
        cylinder(kit, materials.brass, { bottom: 0.57, top: 0.6, radius: 0.2 }),
        cylinder(kit, materials.brass, { bottom: 0.03, top: 0.57, radius: 0.03 }),
        cylinder(kit, materials.brass, { bottom: 0, top: 0.03, radius: 0.19, topRadius: 0.14 }),
    ]);
    const spotsIn = ({ stations }: FloorLayout): StationSpot[] =>
        stations.flatMap((station) => stoolPlaces(station).map((place) => ({ stationId: station.id, ...place })));
    return meshes.map((mesh) => ({ mesh, part: "surroundings", spotsIn }));
}

const SHADE = { bottom: 2.2, top: 2.42, radius: 0.55, topRadius: 0.09 };
/** Flat pictures lying on the carpet need an order of their own, or they flicker where they cross. */
const SHADOW_ORDER = 1;
const LIGHT_ORDER = 2;

function buildLampsAndShadows(kit: FloorKit, materials: ShellMaterials): Repeated[] {
    const flat = (name: string, radius: number, height: number, material: StandardMaterial, order: number): Mesh => {
        const disc = MeshBuilder.CreateDisc(name, { radius: toScene(radius), tessellation: 32 }, kit.scene);
        disc.rotation.x = Math.PI / 2;
        disc.position.y = toScene(height);
        disc.bakeCurrentTransformIntoVertices();
        disc.alphaIndex = order;
        return kit.place(disc, material);
    };
    const spot = (name: string, color: string): DynamicTexture =>
        kit.texture(name, 256, 256, (ctx) => paintSoftSpot(ctx, 256, color));

    const shadowTexture = spot("stationShadow", "rgba(0, 0, 0, 0.9)");
    const shadow = kit.material("stationShadow", { color: "#000000" });
    shadow.opacityTexture = shadowTexture;
    const shadowsUnder =
        (kind: FloorStation["footprint"]["kind"]) =>
        ({ stations }: FloorLayout): StationSpot[] =>
            stations.filter(({ footprint }) => footprint.kind === kind).map(spotOf);
    const lampSpots = ({ rooms, stations }: FloorLayout): StationSpot[] => {
        // Outdoors there is no ceiling to hang a lamp from.
        const indoors = new Set(rooms.filter((room) => !isOutdoors(room)).map(({ id }) => id));
        return stations.filter((station) => isLongTable(station) && indoors.has(station.roomId)).map(spotOf);
    };
    const shade = kit.material("lampShade", { color: Theme.color.signOrange, glow: 0.45, shine: 0.4 });
    const bulb = kit.material("lampBulb", { color: Theme.color.bulbLit, glow: 1 });
    const lamp = mergeByMaterial(kit, [
        cylinder(kit, shade, SHADE),
        cylinder(kit, materials.brass, { bottom: SHADE.top, top: SHADE.top + 0.08, radius: 0.09 }),
        cylinder(kit, materials.brass, { bottom: SHADE.top, top: CEILING_HEIGHT, radius: 0.012 }),
        cylinder(kit, bulb, { bottom: SHADE.bottom - 0.01, top: SHADE.bottom, radius: 0.42 }),
    ]);
    const warm = kit.lightMaterial("lampPool", spot("lampPool", "rgba(255, 214, 150, 0.42)"));
    const hanging = [...lamp, flat("tablePool", 1.2, 0.9, warm, LIGHT_ORDER)];
    return [
        {
            mesh: flat("stationShadow", 1.35, 0.004, shadow, SHADOW_ORDER),
            part: null,
            spotsIn: shadowsUnder("capsule"),
        },
        { mesh: flat("cabinetShadow", 0.65, 0.004, shadow, SHADOW_ORDER), part: null, spotsIn: shadowsUnder("box") },
        ...hanging.map((mesh): Repeated => ({ mesh, part: "surroundings", spotsIn: lampSpots })),
        // The carpet stays lit round a table that someone sits at.
        { mesh: flat("lampPool", 2.6, 0.008, warm, LIGHT_ORDER), part: null, spotsIn: lampSpots },
    ];
}

function isLongTable({ footprint }: FloorStation): boolean {
    return footprint.kind === "capsule" && distanceBetween(footprint.from, footprint.to) > 0;
}
