import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { RoomLook } from "../../casino/floor/CasinoMap";
import { FloorLayout, FloorRoom, WALL_RADIUS } from "../../casino/floor/FloorLayout";
import { outlinePoints } from "../../casino/floor/FloorOutline";
import { beamPanels, doorwaySides, isOutdoors, stripAlong, wallPanels } from "../../casino/floor/FloorSurfaces";
import { placeOfNook } from "../../casino/floor/RoomSight";
import { FloorKit, FloorPart, SurfaceBatch, toScene } from "./FloorKit";
import { buildNook } from "./NookShells";
import { OutdoorShells } from "./OutdoorShells";
import { RoomFittings, WallMaterials } from "./RoomFittings";

type Surface = keyof WallMaterials;

const WAINSCOT_HEIGHT = 1.05;
const RAIL_TOP = 1.11;
/** How far below the ceiling the line of light or moulding runs, from its lower edge to its upper one. */
const COVE = { bottom: 0.2, top: 0.14 };
/** Where the light of a room is: below its ceiling, or over a room that has none. */
const LIGHT_DROP = 0.9;
const OUTDOOR_LIGHT_HEIGHT = 2.9;
const POST_RADIUS = WALL_RADIUS + 0.05;
const LINTEL_THICKNESS = 0.14;
const SILL_WIDTH = 0.1;
const SILL_HEIGHT = 0.004;

/** What a wall is made of from the floor up. Each band starts where the one below it ends. */
const wallBands = (height: number): { surface: Surface; top: number }[] => [
    { surface: "panelling", top: WAINSCOT_HEIGHT },
    { surface: "rail", top: RAIL_TOP },
    { surface: "wallpaper", top: height - COVE.bottom },
    { surface: "cove", top: height - COVE.top },
    { surface: "wallpaper", top: height },
];

export interface Ceiling {
    readonly mesh: Mesh;
    readonly height: number;
}

export interface RoomShells {
    /** The frames round the doorways, which no room's own lamp lights. */
    readonly frames: readonly Mesh[];
    readonly ceilings: readonly Ceiling[];
    /** Everything that is in one room alone. */
    readonly parts: readonly FloorPart[];
}

/** Builds the carpet, walls, ceiling and light of every room and nook, and the frames round the doorways. */
export function buildRooms(kit: FloorKit, layout: FloorLayout): RoomShells {
    const fittings = new RoomFittings(kit);
    const ceilings: Ceiling[] = [];
    const parts: FloorPart[] = [];
    const outdoors = layout.rooms.some(isOutdoors) ? new OutdoorShells(kit, layout, fittings.walnut) : null;
    for (const room of layout.rooms) {
        const places = [{ roomId: room.id }];
        const floor = new SurfaceBatch();
        floor.addLevel(outlinePoints(room.outline), 0, 1);
        const nooks = layout.nooks.filter(({ roomId }) => roomId === room.id);
        const lampHeight = isOutdoors(room) ? OUTDOOR_LIGHT_HEIGHT : room.height - LIGHT_DROP;
        for (const nook of nooks) {
            const height = nook.ceiling === null ? lampHeight : nook.ceiling - LIGHT_DROP;
            const built = buildNook(kit, fittings, nook, height);
            ceilings.push(...built.ceilings);
            parts.push(...built.meshes.map((mesh) => ({ mesh, places: [placeOfNook(nook)] })));
        }
        // The carpet of a nook lies level with that of its room, which gives way to it.
        const sink = nooks.length > 0 ? 1 : 0;
        if (outdoors !== null && isOutdoors(room)) {
            const [lawn, ...border] = outdoors.build(room, floor);
            lawn.material!.zOffset = sink;
            fittings.light(room, lampHeight, [lawn, ...border]);
            parts.push(...[lawn, ...border].map((mesh) => ({ mesh, places })));
            continue;
        }
        const carpet = fittings.carpet(room);
        carpet.zOffset = sink;
        const above = new SurfaceBatch();
        above.addLevel(outlinePoints(room.outline), room.height, -1);
        const roof = kit.surface(`ceiling-${room.id}`, above, fittings.ceiling(room));
        ceilings.push({ mesh: roof, height: room.height });
        const meshes = [
            ...buildWalls(kit, layout, room, fittings.walls(room)),
            kit.surface(`carpet-${room.id}`, floor, carpet),
            roof,
        ];
        fittings.light(room, lampHeight, meshes);
        parts.push(...meshes.map((mesh) => ({ mesh, places })));
    }
    return { frames: buildDoorFrames(kit, layout, fittings), ceilings, parts };
}

function buildWalls(kit: FloorKit, layout: FloorLayout, room: FloorRoom, materials: WallMaterials): Mesh[] {
    const batches: Record<Surface, SurfaceBatch> = {
        panelling: new SurfaceBatch(),
        rail: new SurfaceBatch(),
        wallpaper: new SurfaceBatch(),
        cove: new SurfaceBatch(),
    };
    for (const panel of wallPanels(layout, room)) {
        let bandBottom = 0;
        for (const band of wallBands(room.height)) {
            batches[band.surface].addPanel(panel, bandBottom, band.top);
            bandBottom = band.top;
        }
    }
    return (Object.keys(batches) as Surface[]).map((surface) =>
        kit.surface(`${surface}-${room.id}`, batches[surface], materials[surface]),
    );
}

function buildDoorFrames(kit: FloorKit, layout: FloorLayout, { brass, walnut }: RoomFittings): Mesh[] {
    const post = kit.place(
        MeshBuilder.CreateCylinder(
            "doorPost",
            { diameter: toScene(POST_RADIUS * 2), height: toScene(1), tessellation: 20 },
            kit.scene,
        ),
        brass,
    );
    post.position.y = toScene(0.5);
    post.bakeCurrentTransformIntoVertices();
    kit.repeat(
        post,
        layout.doorways.flatMap(({ path, height }) => [path.from, path.to].map((end) => ({ ...end, height }))),
    );
    const lintels = new SurfaceBatch();
    const sills = new SurfaceBatch();
    for (const { path, height } of layout.doorways) {
        const [bottom, top] = [height - LINTEL_THICKNESS / 2, height + LINTEL_THICKNESS / 2];
        beamPanels(path, POST_RADIUS, bottom, top).forEach((panel) => lintels.addPanel(panel));
        lintels.addLevel(stripAlong(path, POST_RADIUS), bottom, -1);
        lintels.addLevel(stripAlong(path, POST_RADIUS), top, 1);
        // Covers the seam between the carpets of two rooms, whose curves are not drawn from the same points.
        sills.addLevel(stripAlong(path, SILL_WIDTH / 2), SILL_HEIGHT, 1);
    }
    return [post, kit.surface("doorLintels", lintels, walnut), kit.surface("doorSills", sills, brass)];
}

/** The sides of every doorway with the look of the room behind it, for the signs above them. */
export function signSpots(
    layout: FloorLayout,
): { name: string; look: RoomLook; side: ReturnType<typeof doorwaySides>[number] }[] {
    return doorwaySides(layout).map((side) => ({
        name: side.leadsTo.name,
        look: side.leadsTo.look,
        side,
    }));
}
