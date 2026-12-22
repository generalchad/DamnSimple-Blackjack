import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorLayout, FloorRoom, RoomId, WALL_RADIUS } from "../../casino/floor/FloorLayout";
import { CEILING_HEIGHT, DOOR_HEIGHT, doorwaySides, wallPanels } from "../../casino/floor/FloorSurfaces";
import { paintBoomerang, paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { createCarpetTexture } from "../components/CarpetTexture";
import { createWalnutTexture } from "../components/WalnutTexture";
import { FloorKit, QuadBatch, toScene } from "./FloorKit";

interface RoomLook {
    readonly wall: string;
    readonly motif: string;
    readonly neon: string;
    readonly carpetTint: string;
}

/** Each room has its own colours, so a player can tell where they are at a glance. */
export const ROOM_LOOKS: Readonly<Record<RoomId, RoomLook>> = {
    entrance: { wall: "#5B2A2E", motif: "#8A4A3A", neon: Theme.color.mustard, carpetTint: "#FFFFFF" },
    rotunda: { wall: "#17555A", motif: "#2F8A86", neon: Theme.color.accent, carpetTint: "#FFFFFF" },
    "slots-alley": { wall: "#4A1C48", motif: "#7E3A74", neon: Theme.color.neon, carpetTint: "#C8A8E8" },
    "card-pit": { wall: "#1D4A30", motif: "#3A7A50", neon: Theme.color.mustard, carpetTint: "#B8E0B8" },
    "poker-room": { wall: "#6A2418", motif: "#A04A2A", neon: Theme.color.signOrange, carpetTint: "#FFC8A0" },
    "dice-lounge": { wall: "#1B3568", motif: "#3A62A8", neon: Theme.color.accent, carpetTint: "#A8C0FF" },
};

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

/** Builds every room's carpet, walls, ceiling and light, and the frames round the doorways, which it returns. */
export function buildRooms(kit: FloorKit, layout: FloorLayout): Mesh[] {
    const carpet = kit.own(createCarpetTexture(kit.scene, "floorCarpet", 1 / CARPET_TILE, 1 / CARPET_TILE));
    const grain = kit.own(createWalnutTexture(kit.scene, "floorWalnut"));
    grain.uScale = 1 / WALNUT_TILE;
    grain.vScale = 2.2;
    const ceilingTexture = kit.texture("floorCeiling", 512, 512, (ctx) => paintCeiling(ctx, 512));
    ceilingTexture.uScale = ceilingTexture.vScale = 0.4;
    const walnut = kit.material("floorWalnut", { texture: grain, glow: 0.12, shine: 0.25 });
    const brass = kit.material("floorBrass", { color: Theme.color.brass, glow: 0.18, shine: 0.8 });
    const ceiling = kit.material("floorCeiling", { texture: ceilingTexture, glow: 0.7 });

    for (const room of layout.rooms) {
        const look = ROOM_LOOKS[room.id];
        const wallpaper = kit.texture(`wallpaper-${room.id}`, WALLPAPER_SIZE, WALLPAPER_SIZE, (ctx) =>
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
        const meshes = [
            ...buildWalls(kit, layout, room, materials),
            kit.quads(`carpet-${room.id}`, levelOver(room, 0, 1), carpetMaterial),
            kit.quads(`ceiling-${room.id}`, levelOver(room, CEILING_HEIGHT, -1), ceiling),
        ];
        lightRoom(kit, room, meshes);
    }
    return buildDoorFrames(kit, layout, brass, walnut);
}

function levelOver({ minX, maxX, minZ, maxZ }: FloorRoom, height: number, faces: 1 | -1): QuadBatch {
    const batch = new QuadBatch();
    batch.addLevel(minX, maxX, minZ, maxZ, height, faces);
    return batch;
}

function buildWalls(
    kit: FloorKit,
    layout: FloorLayout,
    room: FloorRoom,
    materials: Readonly<Record<Surface, ReturnType<FloorKit["material"]>>>,
): Mesh[] {
    const batches: Record<Surface, QuadBatch> = {
        walnut: new QuadBatch(),
        brass: new QuadBatch(),
        wallpaper: new QuadBatch(),
        neon: new QuadBatch(),
    };
    for (const { from, to, bottom, top, facing } of wallPanels(layout, room)) {
        let bandBottom = 0;
        for (const band of WALL_BANDS) {
            const low = Math.max(bottom, bandBottom);
            const high = Math.min(top, band.top);
            if (high > low) {
                batches[band.surface].addWall(from, to, low, high, facing);
            }
            bandBottom = band.top;
        }
    }
    return (Object.keys(batches) as Surface[]).map((surface) =>
        kit.quads(`${surface}-${room.id}`, batches[surface], materials[surface]),
    );
}

/** One lamp a room that lights only that room, so no surface has to add up every lamp in the building. */
function lightRoom(kit: FloorKit, { id, minX, maxX, minZ, maxZ }: FloorRoom, meshes: Mesh[]): void {
    const middle = new Vector3(toScene((minX + maxX) / 2), toScene(CEILING_HEIGHT - 0.9), toScene((minZ + maxZ) / 2));
    const light = kit.own(new PointLight(`light-${id}`, middle, kit.scene));
    light.diffuse = Color3.FromHexString(Theme.color.lamp);
    light.specular = light.diffuse.scale(0.3);
    light.intensity = 1.1;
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
        layout.doorways.flatMap(({ centre, width, along }) =>
            [-width / 2, width / 2].map((offset) =>
                along === "x" ? { x: centre.x + offset, z: centre.z } : { x: centre.x, z: centre.z + offset },
            ),
        ),
    );
    const lintels = layout.doorways.map(({ centre, width, along }) => {
        const [sizeX, sizeZ] = along === "x" ? [width, POST_RADIUS * 2] : [POST_RADIUS * 2, width];
        const lintel = kit.place(
            MeshBuilder.CreateBox(
                "doorLintel",
                { width: toScene(sizeX), height: toScene(LINTEL_THICKNESS), depth: toScene(sizeZ) },
                kit.scene,
            ),
            walnut,
        );
        lintel.position.set(toScene(centre.x), toScene(DOOR_HEIGHT), toScene(centre.z));
        return lintel;
    });
    return [post, ...lintels];
}

/** The sides of every doorway with the colour of the room behind it, for the signs above them. */
export function signSpots(
    layout: FloorLayout,
): { name: string; color: string; side: ReturnType<typeof doorwaySides>[number] }[] {
    return doorwaySides(layout).map((side) => ({
        name: side.leadsTo.name,
        color: ROOM_LOOKS[side.leadsTo.id].neon,
        side,
    }));
}
