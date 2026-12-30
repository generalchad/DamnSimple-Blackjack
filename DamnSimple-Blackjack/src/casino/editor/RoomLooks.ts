import { CasinoMap, RoomLook } from "../floor/CasinoMap";

export type LookColors = Omit<RoomLook, "style" | "emblem" | "wallpaper" | "brightness">;

/** Colours that go together. */
export interface LookScheme {
    readonly name: string;
    readonly colors: LookColors;
}

const LAMPLIGHT = "#FFE7C2";

/** One scheme for the theme of each room that the casino began with. A room that uses one can still change. */
export const LOOK_SCHEMES: readonly LookScheme[] = [
    // Name, wall, motif, neon, carpet tint, ceiling, ceiling motif.
    ["Entrance Red", "#5B2A2E", "#8A4A3A", "#E9B43C", "#FFFFFF", "#240F12", "#4E2826"],
    ["Rotunda Teal", "#17555A", "#2F8A86", "#3FE0D0", "#FFFFFF", "#0A2427", "#184C4E"],
    ["Slots Purple", "#4A1C48", "#7E3A74", "#FF5FA2", "#C8A8E8", "#1E0B1E", "#472245"],
    ["Card Pit Green", "#1D4A30", "#3A7A50", "#E9B43C", "#B8E0B8", "#0C2014", "#20462D"],
    ["Poker Rust", "#6A2418", "#A04A2A", "#FF6B2C", "#FFC8A0", "#280D08", "#562716"],
    ["Dice Blue", "#1B3568", "#3A62A8", "#3FE0D0", "#A8C0FF", "#0B1630", "#203866"],
].map(([name, wall, motif, neon, carpetTint, ceiling, ceilingMotif]) => ({
    name,
    colors: { wall, motif, neon, carpetTint, ceiling, ceilingMotif, light: LAMPLIGHT },
}));

/** The scheme that a room has every colour of, if there is one. */
export function schemeOf(look: RoomLook): LookScheme | null {
    return LOOK_SCHEMES.find(({ colors }) => hasAll(look, colors)) ?? null;
}

/** The map with some of a room's look changed, or the same map if the room looks like that already. */
export function changeLook(map: CasinoMap, id: string, change: Partial<RoomLook>): CasinoMap {
    const look = map.dressing.looks[id];
    return look === undefined || hasAll(look, change)
        ? map
        : { ...map, dressing: { ...map.dressing, looks: { ...map.dressing.looks, [id]: { ...look, ...change } } } };
}

function hasAll(look: RoomLook, wanted: Partial<RoomLook>): boolean {
    return (Object.keys(wanted) as (keyof RoomLook)[]).every((key) => look[key] === wanted[key]);
}
