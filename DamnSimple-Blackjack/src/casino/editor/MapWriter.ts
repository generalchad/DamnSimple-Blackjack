import {
    CasinoMap,
    MapDoorway,
    MapNook,
    MapRoom,
    MapSpot,
    MAP_VERSION,
    ROOM_STYLES,
    SIGN_EMBLEMS,
    RoomLook,
} from "../floor/CasinoMap";
import { OutlineCorner } from "../floor/FloorOutline";

type Value = string | number | boolean;

/** Lengths are kept to a tenth of a millimetre, so that sums on the way leave no trail of digits. */
function round(value: number): number {
    // Adding zero turns -0 into 0.
    return Math.round(value * 10_000) / 10_000 + 0;
}

function valueText(value: Value): string {
    return JSON.stringify(typeof value === "number" ? round(value) : value);
}

/** Settings on one line, leaving out those that are not set. */
function settings(values: Readonly<Record<string, Value | undefined>>): string {
    return Object.entries(values)
        .flatMap(([key, value]) => (value === undefined ? [] : `"${key}": ${valueText(value)}`))
        .join(", ");
}

function inBraces(values: Readonly<Record<string, Value | undefined>>): string {
    return `{ ${settings(values)} }`;
}

/** Lines inside brackets of their own, one step further in. */
function block(open: "{" | "[", lines: readonly string[], close: "}" | "]"): string {
    const inside = lines.join(",\n").replace(/^/gm, "    ");
    return lines.length === 0 ? `${open}${close}` : `${open}\n${inside}\n${close}`;
}

function spotText({ x, z, heading }: MapSpot): string {
    return inBraces({ x, z, heading });
}

function cornerText({ x, z, bend }: OutlineCorner): string {
    return inBraces({ x, z, bend: bend === 0 ? undefined : bend });
}

function roomText({ id, name, enclosure, height, outline }: MapRoom): string {
    const about = settings({ id, name, enclosure: enclosure === "walls" ? undefined : enclosure, height });
    const corners = `"outline": ${block("[", outline.map(cornerText), "]")}`;
    return block("{", [about, corners], "}");
}

function nookText({ id, name, height, outline }: MapNook): string {
    const corners = outline.map(({ x, z, bend, divider }) =>
        inBraces({ x, z, bend: bend === 0 ? undefined : bend, divider: divider || undefined }),
    );
    return block("{", [settings({ id, name, height }), `"outline": ${block("[", corners, "]")}`], "}");
}

function doorwayText({ x, z, width, height }: MapDoorway): string {
    return inBraces({ x, z, width, height });
}

function lookText(look: RoomLook): string {
    const { style, emblem, wallpaper, wall, motif, neon, carpetTint, ceiling, ceilingMotif, light, brightness } = look;
    const lines = [
        ...(style === ROOM_STYLES[0] ? [] : [{ style }]),
        ...(emblem === SIGN_EMBLEMS[0] ? [] : [{ emblem }]),
        { wallpaper, wall, motif, neon },
        { carpetTint, ceiling, ceilingMotif },
        { light, brightness },
    ];
    return block("{", lines.map(settings), "}");
}

/**
 * A map as the text of a map file, which `readCasinoMap` turns into the same map again. Every room, doorway
 * and station has lines of its own, so that Git shows what was changed and nothing else.
 */
export function writeCasinoMap({ spawn, rooms, nooks, doorways, stations, dressing }: CasinoMap): string {
    const looks = Object.entries(dressing.looks).map(([id, look]) => `${JSON.stringify(id)}: ${lookText(look)}`);
    const places = stations.map(({ id, kind, x, z, heading }) => inBraces({ id, kind, x, z, heading }));
    const looksText = `"looks": ${block("{", looks, "}")}`;
    const parts = [
        `"version": ${MAP_VERSION}`,
        `"spawn": ${spotText(spawn)}`,
        `"rooms": ${block("[", rooms.map(roomText), "]")}`,
        ...(nooks.length === 0 ? [] : [`"nooks": ${block("[", nooks.map(nookText), "]")}`]),
        `"doorways": ${block("[", doorways.map(doorwayText), "]")}`,
        `"stations": ${block("[", places, "]")}`,
        `"dressing": ${block("{", [looksText], "}")}`,
    ];
    return `${block("{", parts, "}")}\n`;
}
