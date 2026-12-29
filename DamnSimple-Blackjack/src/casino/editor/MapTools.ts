import { CasinoMap } from "../floor/CasinoMap";
import { distanceBetween, FloorPoint } from "../floor/FloorGeometry";
import { outlineContains, OutlineCorner, outlineThrough } from "../floor/FloorOutline";
import { STATION_KINDS, StationKindId } from "../floor/StationKinds";
import { addStation, MapEdit } from "./MapEdits";
import { dragPart, Snap, snapPlace } from "./PartMoves";
import { addNook, addRoom, boxBetween, circleRound } from "./RoomEdits";
import { addDoorway } from "./SharedWalls";

/** What the pointer does on the map. Every tool but `choose` adds one thing, and then hands over to it again. */
export type MapTool =
    | { readonly kind: "choose" }
    | { readonly kind: "room" }
    | { readonly kind: "round-room" }
    | { readonly kind: "nook" }
    | { readonly kind: "doorway" }
    | { readonly kind: "station"; readonly station: StationKindId };

export const CHOOSE: MapTool = { kind: "choose" };

/** A room that is clicked and not drawn gets this size, in metres. */
const ROOM_SIZE = 8;
const NOOK_SIZE = 4;
/** A line shorter than this was a click. */
const SHORTEST_LINE = 0.5;
/** How far from a wall a new doorway can be clicked, in metres. */
const DOORWAY_REACH = 2;

export interface ToolUse {
    /** What undo calls it. */
    readonly label: string;
    readonly edit: MapEdit;
    /** Why there is no edit. */
    readonly refusal: string;
}

/** Uses a tool from where the pointer went down to where it is now. The two are the same for a click. */
export function useTool(map: CasinoMap, tool: MapTool, from: FloorPoint, to: FloorPoint, snap: Snap): ToolUse {
    const isDrawn = distanceBetween(from, to) >= SHORTEST_LINE;
    // A click in a room could only add the sliver that sticks out of it.
    const isTaken = !isDrawn && map.rooms.some(({ outline }) => outlineContains(outlineThrough(outline), to));
    /** Between the two places, or of a certain size round a click. */
    const boxFrom = (size: number): readonly OutlineCorner[] => {
        const middle = snapPlace(map, to, snap);
        const half = size / 2;
        return isDrawn
            ? boxBetween(snapPlace(map, from, snap), middle)
            : boxBetween({ x: middle.x - half, z: middle.z - half }, { x: middle.x + half, z: middle.z + half });
    };
    switch (tool.kind) {
        case "choose":
            return { label: "", edit: null, refusal: "" };
        case "room": {
            return newRoom(map, isTaken ? null : boxFrom(ROOM_SIZE));
        }
        case "nook":
            return {
                label: "Add nook",
                edit: addNook(map, boxFrom(NOOK_SIZE)),
                refusal: "A nook goes inside a room, and needs some space of its own.",
            };
        case "round-room": {
            const centre = snapPlace(map, from, snap);
            const radius = isDrawn ? distanceBetween(centre, snapPlace(map, to, snap)) : ROOM_SIZE / 2;
            return newRoom(map, isTaken ? null : circleRound(centre, radius));
        }
        case "doorway": {
            const added = addDoorway(map, to, DOORWAY_REACH);
            return {
                label: "Add doorway",
                edit: added && { map: added, selection: { kind: "doorway", index: map.doorways.length } },
                refusal: "A doorway needs a wall with a room on both sides. Click closer to one.",
            };
        }
        case "station": {
            const added = addStation(map, tool.station, to);
            const { selection } = added;
            const here = { x: 0, z: 0 };
            return {
                label: `Add ${STATION_KINDS[tool.station].name}`,
                edit: { map: dragPart(added.map, selection, here, here, snap), selection },
                refusal: "",
            };
        }
    }
}

function newRoom(map: CasinoMap, outline: readonly OutlineCorner[] | null): ToolUse {
    const edit = outline && addRoom(map, outline);
    return { label: "Add room", edit, refusal: "There is no space for a room here." };
}
