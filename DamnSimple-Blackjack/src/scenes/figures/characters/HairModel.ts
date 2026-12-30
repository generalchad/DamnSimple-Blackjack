import { moved, Point } from "../Space";
import { HeadShape, onBody, onHead } from "./HeadModel";
import { ModelMesh, ModelSpot, PictureArea } from "./ModelMesh";

/** Hair that lies on the head like a cap, thicker in some places than in others. */
export interface HairStyle {
    /** Where the hair ends at some angles from the front, in degrees and metres from the middle of the head. */
    readonly edge: readonly (readonly [degrees: number, height: number])[];
    /** For somebody who is bald on top: how high the hair goes at some angles. It covers the crown without this. */
    readonly top?: HairStyle["edge"];
    /**
     * How far it stands out from the head, in metres.
     * @param up From its edge, 0, to the crown, 1.
     * @param degrees From the front toward the character's right, from -180 to 180.
     */
    readonly depth: (up: number, degrees: number) => number;
    /** How far the hair above the forehead leans to the character's right, in metres. */
    readonly sweep?: number;
}

const COLUMNS = 24;
const ROWS = 7;
const CROWN = 0.143;
/** Keeps the picture beside this one out of the crown, in pixels. */
const INSET = 4;
/** Where the top of the head is, before its middle. */
const MIDDLE = -0.005;

function edgeAt(edge: HairStyle["edge"], degrees: number): number {
    const away = Math.abs(degrees);
    const next = Math.max(
        1,
        edge.findIndex(([at]) => at >= away),
    );
    const [[from, low], [to, high]] = [edge[next - 1], edge[next]];
    return low + ((high - low) * (away - from)) / (to - from);
}

export function addHair(mesh: ModelMesh, shape: HeadShape, style: HairStyle, picture: PictureArea): void {
    const { edge, top, depth, sweep = 0 } = style;
    const rows = Array.from({ length: ROWS + 1 }, (_, row) =>
        Array.from({ length: COLUMNS + 1 }, (_, column): ModelSpot => {
            const degrees = (column / COLUMNS) * 360 - 180;
            const angle = (degrees * Math.PI) / 180;
            const up = row / ROWS;
            const low = edgeAt(edge, degrees);
            const high = top ? edgeAt(top, degrees) : CROWN;
            // Steps get shorter toward the crown, where the head turns over.
            const height = low + (high - low) * (top ? up : Math.sin((up * Math.PI) / 2));
            const at = onHead(shape, height, angle);
            // Outward from a point inside the skull.
            const inside = { x: 0, y: Math.min(height, 0.06), z: -0.01 };
            const way = { x: at.x - inside.x, y: at.y - inside.y, z: at.z - inside.z };
            const size = Math.hypot(way.x, way.y, way.z) || 1;
            const out: Point = { x: way.x / size, y: way.y / size, z: way.z / size };
            // Its edge lies on the skin, and there is none where its two edges meet.
            const thick = high - low < 0.004 ? -0.004 : row === 0 ? 0.001 : depth(up, degrees);
            const front = Math.max(0, Math.cos(angle)) * up;
            const place = moved(at, [out, thick], [{ x: 1, y: 0, z: 0 }, sweep * front]);
            return {
                place: onBody(place, shape),
                u: picture.x + (1 - column / COLUMNS) * picture.width,
                v: picture.y + INSET + (1 - up) * (picture.height - INSET),
                bones: [["head", 1]],
            };
        }),
    );
    if (top) {
        mesh.addGrid("hair", rows);
        return;
    }
    const crown = rows[ROWS];
    const { y } = crown[0].place;
    const middle = { x: 0, y: y + 0.004, z: MIDDLE * shape.size };
    const cap = crown.map((spot): ModelSpot => ({ ...spot, place: middle, v: spot.v + 24 }));
    mesh.addGrid("hair", [...rows, cap]);
}
