import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { distanceBetween } from "../../casino/floor/FloorGeometry";
import { FloorLayout, FloorStation } from "../../casino/floor/FloorLayout";
import { CABINET_HEIGHT, STATION_KINDS, StationKindId } from "../../casino/floor/StationKinds";
import { ENCLOSURE_HEIGHTS } from "../../casino/floor/CasinoMap";
import { placeOfStation, reachOf } from "../../casino/floor/RoomSight";
import { ceilingOver, isOutdoors, stoolPlaces } from "../../casino/floor/FloorSurfaces";
import { placeTable, TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import { SPOT_COUNT } from "../../Constants";
import { DEFAULT_CRAPS_RULES } from "../../games/craps/rules/CrapsRules";
import { AMERICAN_TABLE } from "../../games/pool/rules/PoolTable";
import { findSlotMachine } from "../../games/slots/rules/SlotMachines";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { TableModel } from "../components/TableModel";
import { FLOOR_LAYER } from "../SceneLayers";
import { paintCabinetFront } from "../slots/CabinetArt";
import { CABINET, DECK } from "../slots/CabinetLayout";
import { layFeltPrint } from "../baccarat/BaccaratFelt";
import { buildDiceWall, layCrapsPrint } from "../craps/CrapsFelt";
import { buildTableBase } from "../crokinole/BoardTableModel";
import { buildDartboard } from "../darts/DartBoardModel";
import { buildPoolTable } from "../pool/PoolTableModel";
import { BOARD_TABLES } from "./BoardTables";
import { buildCueTable } from "./CueTables";
import { FLOOR_GAMES } from "./FloorGames";
import { FloorKit, paintSoftSpot, FloorPart, toScene, Spot } from "./FloorKit";
import { BULB_ROW_LENGTH, paintNeon } from "./NeonLights";
import { buildPaintedBoard } from "./PaintedBoards";
import {
    box,
    buildRoundEndedTable,
    createTableMaterials,
    cylinder,
    FELT_LOOK,
    TableMaterials,
} from "./RoundEndedTable";

/** What is on a table's felt, for the games that have a real table to match. */
const FELT_PRINTS: Partial<Record<StationKindId, (kit: FloorKit, materials: TableMaterials) => Mesh[]>> = {
    baccarat: (kit) => [layFeltPrint(kit)],
    craps: (kit, { brass }) => [layCrapsPrint(kit, DEFAULT_CRAPS_RULES).mesh, ...buildDiceWall(kit, brass)],
};

interface ShellMaterials extends TableMaterials {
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
            return buildFeltTable(kit, station, materials, model.felt);
        case "slot-machine":
            return buildCabinet(kit, station, materials, model.color);
        case "pool-table":
            return buildPoolTable(kit, AMERICAN_TABLE, materials);
        case "dartboard":
            return buildDartboard(kit, materials);
        case "board-table":
            return BOARD_TABLES[model.board](kit, tableSizeOf(station), materials);
        case "cue-table":
            return buildCueTable(kit, model.game, materials);
        case "painted-board":
            return buildPaintedBoard(kit, model.game, tableSizeOf(station));
        case "floor-game":
            return FLOOR_GAMES[model.game](kit, boxSizeOf(station), materials);
    }
}

/** A still model, or the part of one that several kinds of table share, by a name of its own. */
interface NamedModel {
    readonly name: string;
    readonly build: () => Mesh[];
}

function modelsOf(kit: FloorKit, station: FloorStation, materials: ShellMaterials): NamedModel[] {
    const own = { name: station.kind, build: () => buildModel(kit, station, materials) };
    if (STATION_KINDS[station.kind].model.type !== "painted-board") {
        return [own];
    }
    const size = tableSizeOf(station);
    const base = {
        name: `base-${size.reach.toFixed(2)}-${size.radius.toFixed(2)}`,
        build: () => buildTableBase(kit, size, materials),
    };
    return [base, own];
}

/** The table itself, or the lamp, its light and the stools, which would be in the way of a player looking down. */
type StandInPart = "table" | "surroundings";

interface MeshCopy {
    readonly part: StandInPart;
    readonly mesh: Mesh;
    readonly index: number;
    readonly place: Matrix;
}

interface StationSpot extends Spot {
    readonly stationId: string;
}

const NOWHERE = Matrix.Zero();

function spotOf(station: FloorStation): StationSpot {
    return { stationId: station.id, ...station.centre, turn: placeTable(station).rotationY };
}

/** The still models that stand where real tables go, with their lamps and stools. */
export class StandIns {
    private readonly copies = new Map<string, MeshCopy[]>();
    /** The parts of stations that are cleared away. */
    private readonly hidden = new Set<string>();

    public clear(): void {
        this.hidden.clear();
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
        const key = `${stationId} ${part}`;
        if (this.hidden.has(key) !== isShown) {
            return;
        }
        if (isShown) {
            this.hidden.delete(key);
        } else {
            this.hidden.add(key);
        }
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
    private readonly hangers: Repeated;
    private readonly models = new Map<string, readonly Mesh[]>();
    private shown: readonly FloorPart[] = [];

    constructor(
        private readonly kit: FloorKit,
        bulbs: DynamicTexture,
    ) {
        this.materials = {
            ...createTableMaterials(kit),
            bulbs: kit.material("stationBulbs", { texture: bulbs, glow: 1 }),
        };
        this.stools = buildStools(kit, this.materials);
        this.lampsAndShadows = buildLampsAndShadows(kit, this.materials);
        this.hangers = buildHangers(kit, this.materials);
    }

    /** What needs light. */
    public get lit(): Mesh[] {
        return [...[...this.models.values()].flat(), ...this.stools.map(({ mesh }) => mesh)];
    }

    /** The models of the stations that are there, with the places they are in. */
    public get parts(): readonly FloorPart[] {
        return this.shown;
    }

    public show(layout: FloorLayout): void {
        this.standIns.clear();
        const users = new Map<string, FloorStation[]>();
        for (const station of layout.stations) {
            for (const { name, build } of modelsOf(this.kit, station, this.materials)) {
                if (!this.models.has(name)) {
                    this.models.set(name, mergeByMaterial(this.kit, build()));
                }
                users.set(name, [...(users.get(name) ?? []), station]);
            }
        }
        this.shown = [...this.models].flatMap(([name, meshes]) => {
            const stations = users.get(name) ?? [];
            const spots = stations.map(spotOf);
            const places = stations.map(placeOfStation);
            meshes.forEach((mesh) => this.standIns.add(this.kit, "table", mesh, spots));
            return meshes.map((mesh) => ({ mesh, places }));
        });
        for (const { mesh, part, spotsIn } of [...this.stools, ...this.lampsAndShadows, this.hangers]) {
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

/** The table players sit down at, so that sitting down does not change what it looks like. */
function buildBlackjackTable(kit: FloorKit): Mesh[] {
    const top = kit.own(new TransformNode("blackjackShell", kit.scene));
    top.position.y = toScene(TABLE_TOP_HEIGHT);
    const model = kit.own(new TableModel(top, SPOT_COUNT, -toScene(TABLE_TOP_HEIGHT)));
    return model.meshes;
}

const FRONT_PIXELS_PER_METRE = 700;

function tableSizeOf({ footprint, id }: FloorStation): { reach: number; radius: number } {
    if (footprint.kind !== "capsule") {
        throw new Error(`${id} is not a table.`);
    }
    return { reach: distanceBetween(footprint.from, footprint.to) / 2, radius: footprint.radius };
}

function boxSizeOf({ kind }: FloorStation): { width: number; depth: number; height: number } {
    const { space } = STATION_KINDS[kind];
    if (space.shape !== "box") {
        throw new Error(`${kind} has no square corners.`);
    }
    return space;
}

function buildFeltTable(kit: FloorKit, station: FloorStation, materials: TableMaterials, color: string) {
    const { kind } = station;
    const size = tableSizeOf(station);
    const print = FELT_PRINTS[kind];
    return [
        ...buildRoundEndedTable(kit, size, materials, kit.material(`felt-${kind}`, { color, ...FELT_LOOK })),
        ...(print?.(kit, materials) ?? []),
    ];
}

/** The machine players sit down at, painted on one flat front instead of built. */
function buildCabinet(kit: FloorKit, { kind }: FloorStation, materials: ShellMaterials, color: string): Mesh[] {
    const machine = findSlotMachine(kind);
    const { width, depth, bottom, top } = CABINET;
    const [pixelsX, pixelsY] = [width, top - bottom].map((metres) => Math.round(metres * FRONT_PIXELS_PER_METRE));
    const front = kit.texture(`cabinet-${kind}`, pixelsX, pixelsY, (ctx) =>
        paintCabinetFront(ctx, FRONT_PIXELS_PER_METRE, machine, color),
    );
    const body = kit.material(`cabinet-${kind}`, { color, glow: 0.12, shine: 0.6 });
    const face = kit.place(
        MeshBuilder.CreatePlane("part", { width: toScene(width), height: toScene(top - bottom) }, kit.scene),
        kit.material(`cabinetFront-${kind}`, { texture: front, glow: 0.8 }),
    );
    face.position.set(0, toScene((bottom + top) / 2), toScene(depth / 2 + 0.005));
    face.rotation.y = Math.PI;
    const rim = { width: width + 0.04, depth: depth + 0.04 };
    return [
        box(kit, body, { width, depth, bottom, top }),
        box(kit, materials.brass, { ...rim, bottom: 0, top: bottom }),
        box(kit, materials.brass, { ...rim, bottom: top, top: CABINET_HEIGHT }),
        box(kit, materials.brass, DECK, 0, (depth + DECK.depth) / 2),
        face,
    ];
}

const COUNTER_HEIGHT = 1.08;
const CANOPY = { bottom: 2.45, top: 3.15, radius: 1.3 };

/** A brass register with a stepped housing, dark display, keys and a drawer pull. */
function buildRegister(kit: FloorKit, materials: ShellMaterials, radius: number): Mesh[] {
    const { brass, walnut, leather } = materials;
    const y = COUNTER_HEIGHT + 0.01;
    const z = radius - 0.42;
    const parts = [
        box(kit, walnut, { width: 0.48, depth: 0.42, bottom: y, top: y + 0.12 }, 0, z),
        box(kit, brass, { width: 0.22, depth: 0.045, bottom: y + 0.04, top: y + 0.075 }, 0, z + 0.22),
        box(kit, brass, { width: 0.46, depth: 0.4, bottom: y + 0.12, top: y + 0.16 }, 0, z),
        box(kit, brass, { width: 0.44, depth: 0.17, bottom: y + 0.16, top: y + 0.39 }, 0, z - 0.1),
        box(kit, leather, { width: 0.38, depth: 0.02, bottom: y + 0.24, top: y + 0.36 }, 0, z - 0.01),
    ];
    for (const x of [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15]) {
        for (const offset of [0.03, 0.09, 0.15]) {
            parts.push(cylinder(kit, leather, { bottom: y + 0.16, top: y + 0.19, radius: 0.022 }, x, z + offset));
        }
    }
    return parts;
}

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
        cylinder(kit, materials.brass, { bottom: CANOPY.top, top: USUAL_CEILING, radius: 0.5, topRadius: DESK_COLUMN }),
        ...buildRegister(kit, materials, radius),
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

/** Everything that hangs from the ceiling is made for this height, and a tall room adds what is missing. */
const USUAL_CEILING = ENCLOSURE_HEIGHTS.walls;
const LAMP_CORD = 0.012;
const DESK_COLUMN = 0.9;

/** What carries lamps and the round desk's column on up to the ceiling of a tall room. */
function buildHangers(kit: FloorKit, materials: ShellMaterials): Repeated {
    const spotsIn = (layout: FloorLayout): StationSpot[] =>
        layout.stations
            .filter(({ footprint }) => footprint.kind === "capsule")
            .map((station) => ({
                ...spotOf(station),
                bottom: USUAL_CEILING,
                height: (ceilingOver(layout, station) ?? 0) - USUAL_CEILING,
                width: 2 * (hasLamp(station) ? LAMP_CORD : DESK_COLUMN),
            }))
            .filter(({ height }) => height > 0);
    const mesh = cylinder(kit, materials.brass, { bottom: 0, top: 1, radius: 0.5 });
    return { mesh, part: "surroundings", spotsIn };
}

const SHADE = { bottom: 2.2, top: 2.42, radius: 0.55, topRadius: 0.09 };
/** Flat pictures lying on the carpet need an order of their own, or they flicker where they cross. */
const SHADOW_ORDER = 1;
const LIGHT_ORDER = 2;
const CABINET_SHADOW = 0.65;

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
        return stations.filter((station) => hasLamp(station) && indoors.has(station.roomId)).map(spotOf);
    };
    const shade = kit.material("lampShade", { color: Theme.color.signOrange, glow: 0.45, shine: 0.4 });
    const bulb = kit.material("lampBulb", { color: Theme.color.bulbLit, glow: 1 });
    const lamp = mergeByMaterial(kit, [
        cylinder(kit, shade, SHADE),
        cylinder(kit, materials.brass, { bottom: SHADE.top, top: SHADE.top + 0.08, radius: 0.09 }),
        cylinder(kit, materials.brass, { bottom: SHADE.top, top: USUAL_CEILING, radius: LAMP_CORD }),
        cylinder(kit, bulb, { bottom: SHADE.bottom - 0.01, top: SHADE.bottom, radius: 0.42 }),
    ]);
    const warm = kit.lightMaterial("lampPool", spot("lampPool", "rgba(255, 214, 150, 0.42)"));
    return [
        {
            mesh: flat("stationShadow", 1.35, 0.004, shadow, SHADOW_ORDER),
            part: null,
            spotsIn: shadowsUnder("capsule"),
        },
        {
            mesh: flat("cabinetShadow", CABINET_SHADOW, 0.004, shadow, SHADOW_ORDER),
            part: null,
            // Under a longer thing the spot would lie in the middle, or on open grass.
            spotsIn: (layout) =>
                shadowsUnder("box")({
                    ...layout,
                    stations: layout.stations.filter((station) => reachOf(station.kind) < 2 * CABINET_SHADOW),
                }),
        },
        ...lamp.map((mesh): Repeated => ({ mesh, part: "surroundings", spotsIn: lampSpots })),
        // A real table has a light of its own, and things on it that would stick out of this one.
        { mesh: flat("tablePool", 1.2, 0.9, warm, LIGHT_ORDER), part: "table", spotsIn: lampSpots },
        // The carpet stays lit round a table that someone sits at.
        { mesh: flat("lampPool", 2.6, 0.008, warm, LIGHT_ORDER), part: null, spotsIn: lampSpots },
    ];
}

/** Every table has a lamp over it but the round desk, which has a canopy. */
function hasLamp({ kind }: FloorStation): boolean {
    const { space, model } = STATION_KINDS[kind];
    return space.shape === "table" && model.type !== "concierge-desk";
}
