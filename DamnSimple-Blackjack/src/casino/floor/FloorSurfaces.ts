import { distanceBetween, FloorPoint, headingVector, rectContains } from "./FloorGeometry";
import { Doorway, FloorLayout, FloorRoom, FloorStation, WALL_RADIUS, wallsOfRoom } from "./FloorLayout";
import { TABLE_TOP_HEIGHT } from "./StationPlacement";

/** Heights in metres. */
export const CEILING_HEIGHT = 3.8;
export const DOOR_HEIGHT = 2.2;
export const CABINET_HEIGHT = 1.9;

/** The size of the sign over each side of a doorway, in metres. */
export const DOOR_SIGN = { width: 2.5, height: 0.66, depth: 0.12 };

/** One flat piece of wall as a room sees it, from floor level `bottom` to `top`. */
export interface WallPanel {
    readonly from: FloorPoint;
    readonly to: FloorPoint;
    readonly bottom: number;
    readonly top: number;
    /** The unit direction the panel faces, into the room. */
    readonly facing: FloorPoint;
}

/** One side of a doorway: what a player sees on it from `room`, and the room it leads to. */
export interface DoorwaySide {
    readonly doorway: Doorway;
    readonly room: FloorRoom;
    readonly leadsTo: FloorRoom;
    readonly facing: FloorPoint;
}

function centreOf({ minX, maxX, minZ, maxZ }: FloorRoom): FloorPoint {
    return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/** The wall face on a room's side of the line from `from` to `to`. */
function panelFacing(room: FloorRoom, from: FloorPoint, to: FloorPoint, bottom: number, top: number): WallPanel {
    const length = distanceBetween(from, to);
    const across = { x: (from.z - to.z) / length, z: (to.x - from.x) / length };
    const centre = centreOf(room);
    const inward = across.x * (centre.x - from.x) + across.z * (centre.z - from.z) >= 0 ? 1 : -1;
    const facing = { x: across.x * inward, z: across.z * inward };
    const onFace = ({ x, z }: FloorPoint): FloorPoint => ({
        x: x + facing.x * WALL_RADIUS,
        z: z + facing.z * WALL_RADIUS,
    });
    return { from: onFace(from), to: onFace(to), bottom, top, facing };
}

/** The two sides of every doorway. */
export function doorwaySides({ rooms, doorways }: FloorLayout): DoorwaySide[] {
    return doorways.flatMap((doorway) => {
        const { centre, along } = doorway;
        return [1, -1].map((side) => {
            const facing = along === "x" ? { x: 0, z: side } : { x: side, z: 0 };
            const roomOn = (direction: number): FloorRoom => {
                const point = { x: centre.x + facing.x * direction, z: centre.z + facing.z * direction };
                const room = rooms.find((candidate) => rectContains(candidate, point));
                if (room === undefined) {
                    throw new Error(`The doorway at ${centre.x}, ${centre.z} opens onto no room.`);
                }
                return room;
            };
            return { doorway, room: roomOn(1), leadsTo: roomOn(-1), facing };
        });
    });
}

/** Everything that closes a room in: its walls, and the pieces above its doorways. */
export function wallPanels(layout: FloorLayout, room: FloorRoom): WallPanel[] {
    const walls = wallsOfRoom(room, layout.doorways).map(({ from, to }) =>
        panelFacing(room, from, to, 0, CEILING_HEIGHT),
    );
    const lintels = doorwaySides(layout)
        .filter((side) => side.room === room)
        .map(({ doorway: { centre, width, along } }) => {
            const [halfX, halfZ] = along === "x" ? [width / 2, 0] : [0, width / 2];
            const from = { x: centre.x - halfX, z: centre.z - halfZ };
            const to = { x: centre.x + halfX, z: centre.z + halfZ };
            return panelFacing(room, from, to, DOOR_HEIGHT, CEILING_HEIGHT);
        });
    return [...walls, ...lintels];
}

/** How high a station stands, so that a tap over a low table goes to what is behind it. */
export function stationHeight({ footprint }: FloorStation): number {
    if (footprint.kind === "box") {
        return CABINET_HEIGHT;
    }
    // The round counter holds up a canopy that reaches the ceiling.
    return distanceBetween(footprint.from, footprint.to) === 0 ? CEILING_HEIGHT : TABLE_TOP_HEIGHT;
}

/** How far a stool's middle stands out from the table or cabinet it belongs to. */
const STOOL_GAP = 0.15;
/** Where the stools stand along a table, from one end (-1) to the other (1). The middle stays open for walking up. */
const TABLE_STOOLS = [-0.95, -0.5, 0.5, 0.95];

/** Where a station's stools stand. */
export function stoolPlaces({ centre, heading, footprint }: FloorStation): FloorPoint[] {
    const back = headingVector(heading + Math.PI);
    const across = headingVector(heading + Math.PI / 2);
    const place = (sideways: number, out: number): FloorPoint => ({
        x: centre.x + across.x * sideways + back.x * out,
        z: centre.z + across.z * sideways + back.z * out,
    });
    if (footprint.kind === "box") {
        return [place(0, (footprint.maxZ - footprint.minZ) / 2 + STOOL_GAP)];
    }
    const reach = distanceBetween(footprint.from, footprint.to) / 2;
    if (reach === 0) {
        return []; // A round counter is for standing at.
    }
    const radius = footprint.radius + STOOL_GAP;
    return TABLE_STOOLS.map((share) => {
        const sideways = share * (reach + radius);
        const pastTheEnd = Math.max(0, Math.abs(sideways) - reach);
        return place(sideways, Math.sqrt(radius * radius - pastTheEnd * pastTheEnd));
    });
}
