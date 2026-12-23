import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { RoomLook } from "../../casino/floor/CasinoMap";
import { FloorLayout, FloorRoom, WALL_RADIUS } from "../../casino/floor/FloorLayout";
import { outlinePoints } from "../../casino/floor/FloorOutline";
import {
    beamPanels,
    CEILING_HEIGHT,
    DOOR_HEIGHT,
    doorwaySides,
    isOutdoors,
    stripAlong,
    wallPanels,
} from "../../casino/floor/FloorSurfaces";
import { paintBoomerang, paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { createCarpetTexture } from "../components/CarpetTexture";
import { createWalnutTexture } from "../components/WalnutTexture";
import { FloorKit, SurfaceBatch, toScene } from "./FloorKit";
import { OutdoorShells } from "./OutdoorShells";

const WAINSCOT_HEIGHT = 1.05;
const RAIL_TOP = 1.11;
const COVE_BOTTOM = 3.6;
const COVE_TOP = 3.66;
const CARPET_TILE = 1.7;
const WALLPAPER_TILE = 1.4;
const WALLPAPER_SIZE = 512;
const WALNUT_TILE = 3;
const POST_RADIUS = WALL_RADIUS + 0.05;
const LINTEL_THICKNESS = 0.14;
const SILL_WIDTH = 0.1;
const SILL_HEIGHT = 0.004;

/** What a wall is made of from the floor up. Each band starts where the one below it ends. */
const WALL_BANDS = [
    { surface: "walnut", top: WAINSCOT_HEIGHT },
    { surface: "brass", top: RAIL_TOP },
    { surface: "wallpaper", top: COVE_BOTTOM },
    { surface: "neon", top: COVE_TOP },
    { surface: "wallpaper", top: CEILING_HEIGHT },
] as const;

type Surface = (typeof WALL_BANDS)[number]["surface"];

function paintWallpaper(ctx: CanvasRenderingContext2D, { wall, motif }: RoomLook): void {
    const cell = WALLPAPER_SIZE / 2;
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, WALLPAPER_SIZE, WALLPAPER_SIZE);
    for (const [column, row] of [
        [0, 0],
        [1, 1],
    ]) {
        paintStarburst(ctx, (column + 0.5) * cell, (row + 0.5) * cell, 62, 12, 8, motif);
        paintBoomerang(ctx, (1.5 - column) * cell, (row + 0.5) * cell, 120, 26, column ? 0.5 : -0.5, motif);
    }
}

function paintCeiling(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.fillStyle = "#0E1B22";
    ctx.fillRect(0, 0, size, size);
    paintStarburst(ctx, size / 2, size / 2, size * 0.2, size * 0.035, 8, "#1D3640");
    ctx.fillStyle = Theme.color.bulbLit;
    for (const [x, y] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
    ]) {
        ctx.beginPath();
        ctx.arc(x * size, y * size, size * 0.012, 0, Math.PI * 2);
        ctx.fill();
    }
}

export interface RoomShells {
    /** The frames round the doorways, which no room's own lamp lights. */
    readonly frames: readonly Mesh[];
    readonly ceilings: readonly Mesh[];
}

/** Builds every room's carpet, walls, ceiling and light, and the frames round the doorways. */
export function buildRooms(kit: FloorKit, layout: FloorLayout): RoomShells {
    const carpet = kit.painted("floorCarpet", () =>
        createCarpetTexture(kit.scene, "floorCarpet", 1 / CARPET_TILE, 1 / CARPET_TILE),
    );
    const grain = kit.painted("floorWalnut", () => createWalnutTexture(kit.scene, "floorWalnut"));
    grain.uScale = 1 / WALNUT_TILE;
    grain.vScale = 2.2;
    const ceilingTexture = kit.texture("floorCeiling", 512, 512, (ctx) => paintCeiling(ctx, 512));
    ceilingTexture.uScale = ceilingTexture.vScale = 0.4;
    const walnut = kit.material("floorWalnut", { texture: grain, glow: 0.12, shine: 0.25 });
    const brass = kit.material("floorBrass", { color: Theme.color.brass, glow: 0.18, shine: 0.8 });
    const ceiling = kit.material("floorCeiling", { texture: ceilingTexture, glow: 0.7 });

    const ceilings: Mesh[] = [];
    const outdoors = layout.rooms.some(isOutdoors) ? new OutdoorShells(kit, layout, walnut) : null;
    for (const room of layout.rooms) {
        const floor = new SurfaceBatch();
        floor.addLevel(outlinePoints(room.outline), 0, 1);
        if (outdoors !== null && isOutdoors(room)) {
            lightRoom(kit, room, outdoors.build(room, floor));
            continue;
        }
        const { look } = room;
        const wallpaper = kit.texture(`wallpaper-${look.wall}-${look.motif}`, WALLPAPER_SIZE, WALLPAPER_SIZE, (ctx) =>
            paintWallpaper(ctx, look),
        );
        wallpaper.uScale = wallpaper.vScale = 1 / WALLPAPER_TILE;
        const materials = {
            walnut,
            brass,
            wallpaper: kit.material(`wallpaper-${room.id}`, { texture: wallpaper, glow: 0.22 }),
            neon: kit.material(`cove-${room.id}`, { color: look.neon, glow: 1 }),
        };
        const carpetMaterial = kit.material(`carpet-${room.id}`, {
            color: look.carpetTint,
            texture: carpet,
            glow: 0.15,
        });
        const above = new SurfaceBatch();
        above.addLevel(outlinePoints(room.outline), CEILING_HEIGHT, -1);
        const roof = kit.surface(`ceiling-${room.id}`, above, ceiling);
        ceilings.push(roof);
        lightRoom(kit, room, [
            ...buildWalls(kit, layout, room, materials),
            kit.surface(`carpet-${room.id}`, floor, carpetMaterial),
            roof,
        ]);
    }
    return { frames: buildDoorFrames(kit, layout, brass, walnut), ceilings };
}

function buildWalls(
    kit: FloorKit,
    layout: FloorLayout,
    room: FloorRoom,
    materials: Readonly<Record<Surface, ReturnType<FloorKit["material"]>>>,
): Mesh[] {
    const batches: Record<Surface, SurfaceBatch> = {
        walnut: new SurfaceBatch(),
        brass: new SurfaceBatch(),
        wallpaper: new SurfaceBatch(),
        neon: new SurfaceBatch(),
    };
    for (const panel of wallPanels(layout, room)) {
        let bandBottom = 0;
        for (const band of WALL_BANDS) {
            batches[band.surface].addPanel(panel, bandBottom, band.top);
            bandBottom = band.top;
        }
    }
    return (Object.keys(batches) as Surface[]).map((surface) =>
        kit.surface(`${surface}-${room.id}`, batches[surface], materials[surface]),
    );
}

/** One lamp a room that lights only that room, so no surface has to add up every lamp in the building. */
function lightRoom(kit: FloorKit, { id, look, outline }: FloorRoom, meshes: Mesh[]): void {
    const { minX, maxX, minZ, maxZ } = outline.bounds;
    const middle = new Vector3(toScene((minX + maxX) / 2), toScene(CEILING_HEIGHT - 0.9), toScene((minZ + maxZ) / 2));
    const light = kit.own(new PointLight(`light-${id}`, middle, kit.scene));
    light.diffuse = Color3.FromHexString(look.light);
    light.specular = light.diffuse.scale(0.3);
    light.intensity = look.brightness;
    light.range = toScene(Math.max(maxX - minX, maxZ - minZ));
    light.includedOnlyMeshes = meshes;
}

function buildDoorFrames(
    kit: FloorKit,
    layout: FloorLayout,
    brass: ReturnType<FloorKit["material"]>,
    walnut: ReturnType<FloorKit["material"]>,
): Mesh[] {
    const post = kit.place(
        MeshBuilder.CreateCylinder(
            "doorPost",
            { diameter: toScene(POST_RADIUS * 2), height: toScene(DOOR_HEIGHT), tessellation: 20 },
            kit.scene,
        ),
        brass,
    );
    post.position.y = toScene(DOOR_HEIGHT / 2);
    post.bakeCurrentTransformIntoVertices();
    kit.repeat(
        post,
        layout.doorways.flatMap(({ path }) => [path.from, path.to]),
    );
    const lintels = new SurfaceBatch();
    const sills = new SurfaceBatch();
    const [bottom, top] = [DOOR_HEIGHT - LINTEL_THICKNESS / 2, DOOR_HEIGHT + LINTEL_THICKNESS / 2];
    for (const { path } of layout.doorways) {
        beamPanels(path, POST_RADIUS, bottom, top).forEach((panel) => lintels.addPanel(panel));
        lintels.addLevel(stripAlong(path, POST_RADIUS), bottom, -1);
        lintels.addLevel(stripAlong(path, POST_RADIUS), top, 1);
        // Covers the seam between the carpets of two rooms, whose curves are not drawn from the same points.
        sills.addLevel(stripAlong(path, SILL_WIDTH / 2), SILL_HEIGHT, 1);
    }
    return [post, kit.surface("doorLintels", lintels, walnut), kit.surface("doorSills", sills, brass)];
}

/** The sides of every doorway with the colour of the room behind it, for the signs above them. */
export function signSpots(
    layout: FloorLayout,
): { name: string; color: string; side: ReturnType<typeof doorwaySides>[number] }[] {
    return doorwaySides(layout).map((side) => ({
        name: side.leadsTo.name,
        color: side.leadsTo.look.neon,
        side,
    }));
}
