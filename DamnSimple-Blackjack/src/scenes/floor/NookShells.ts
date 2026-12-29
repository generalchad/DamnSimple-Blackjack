import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { DIVIDER_RADIUS, FloorNook } from "../../casino/floor/FloorLayout";
import { outlinePoints } from "../../casino/floor/FloorOutline";
import { DIVIDER_HEIGHT, stripAlong, valancePanels } from "../../casino/floor/FloorSurfaces";
import { FloorKit, SurfaceBatch } from "./FloorKit";
import { RoomFittings } from "./RoomFittings";
import type { Ceiling } from "./RoomShells";

/** The rail on top of a divider, in metres. */
const RAIL = { height: 0.06, overhang: 0.03 };
/** The strip round a nook's carpet, which covers the seam between it and the carpet of the hall. */
const TRIM = { width: 0.06, height: 0.004 };
/** How much of the edge round a nook's ceiling is lit or moulded, from below. */
const VALANCE_LIP = 0.06;

/** Builds a nook's carpet, dividers, ceiling and lamp. Its ceiling comes back too, if it has one of its own. */
export function buildNook(
    kit: FloorKit,
    fittings: RoomFittings,
    nook: FloorNook,
    lampHeight: number,
): { readonly meshes: readonly Mesh[]; readonly ceilings: readonly Ceiling[] } {
    const { id, outline, dividers, ceiling } = nook;
    const materials = fittings.walls(nook);
    const corners = outlinePoints(outline);

    const carpet = new SurfaceBatch();
    carpet.addLevel(corners, 0, 1);
    const rails = new SurfaceBatch();
    outline.sides.forEach((side) => rails.addLevel(stripAlong(side, TRIM.width / 2), TRIM.height, 1));
    const meshes = [kit.surface(`carpet-${id}`, carpet, fittings.carpet(nook))];

    if (dividers.length > 0) {
        const panels = new SurfaceBatch();
        dividers.forEach((path) => {
            const strip = stripAlong(path, DIVIDER_RADIUS + RAIL.overhang);
            rails.addLevel(strip, DIVIDER_HEIGHT, 1);
            rails.addLevel(strip, DIVIDER_HEIGHT - RAIL.height, -1);
            rails.addEdge(strip, DIVIDER_HEIGHT - RAIL.height, DIVIDER_HEIGHT);
            panels.addEdge(stripAlong(path, DIVIDER_RADIUS), 0, DIVIDER_HEIGHT - RAIL.height);
        });
        meshes.push(kit.surface(`dividers-${id}`, panels, materials.panelling));
    }
    meshes.push(kit.surface(`rails-${id}`, rails, materials.rail));

    const ceilings: Ceiling[] = [];
    if (ceiling !== null) {
        const [lip, valance, above] = [new SurfaceBatch(), new SurfaceBatch(), new SurfaceBatch()];
        for (const panel of valancePanels(nook)) {
            lip.addPanel(panel, panel.bottom, panel.bottom + VALANCE_LIP);
            valance.addPanel(panel, panel.bottom + VALANCE_LIP);
        }
        above.addLevel(corners, ceiling, -1);
        const roof = kit.surface(`ceiling-${id}`, above, fittings.ceiling(nook));
        ceilings.push({ mesh: roof, height: ceiling });
        meshes.push(
            roof,
            kit.surface(`lip-${id}`, lip, materials.cove),
            kit.surface(`valance-${id}`, valance, materials.wallpaper),
        );
    }
    fittings.light(nook, lampHeight, meshes);
    return { meshes, ceilings };
}
