import { CasinoMap, RoomLook } from "../floor/CasinoMap";

export type LookColors = Omit<RoomLook, "wallpaper" | "brightness">;

/** Colours that go together. */
export interface LookScheme {
    readonly name: string;
    readonly colors: LookColors;
}

const LAMPLIGHT = "#FFE7C2";

/** One scheme for the theme of each room that the casino began with. A room that uses one can still change. */
export const LOOK_SCHEMES: readonly LookScheme[] = [
    {
        name: "Entrance Red",
        colors: {
            wall: "#5B2A2E",
            motif: "#8A4A3A",
            neon: "#E9B43C",
            carpetTint: "#FFFFFF",
            ceiling: "#240F12",
            ceilingMotif: "#4E2826",
            light: LAMPLIGHT,
        },
    },
    {
        name: "Rotunda Teal",
        colors: {
            wall: "#17555A",
            motif: "#2F8A86",
            neon: "#3FE0D0",
            carpetTint: "#FFFFFF",
            ceiling: "#0A2427",
            ceilingMotif: "#184C4E",
            light: LAMPLIGHT,
        },
    },
    {
        name: "Slots Purple",
        colors: {
            wall: "#4A1C48",
            motif: "#7E3A74",
            neon: "#FF5FA2",
            carpetTint: "#C8A8E8",
            ceiling: "#1E0B1E",
            ceilingMotif: "#472245",
            light: LAMPLIGHT,
        },
    },
    {
        name: "Card Pit Green",
        colors: {
            wall: "#1D4A30",
            motif: "#3A7A50",
            neon: "#E9B43C",
            carpetTint: "#B8E0B8",
            ceiling: "#0C2014",
            ceilingMotif: "#20462D",
            light: LAMPLIGHT,
        },
    },
    {
        name: "Poker Rust",
        colors: {
            wall: "#6A2418",
            motif: "#A04A2A",
            neon: "#FF6B2C",
            carpetTint: "#FFC8A0",
            ceiling: "#280D08",
            ceilingMotif: "#562716",
            light: LAMPLIGHT,
        },
    },
    {
        name: "Dice Blue",
        colors: {
            wall: "#1B3568",
            motif: "#3A62A8",
            neon: "#3FE0D0",
            carpetTint: "#A8C0FF",
            ceiling: "#0B1630",
            ceilingMotif: "#203866",
            light: LAMPLIGHT,
        },
    },
];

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
