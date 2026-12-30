import {
    CasinoMap,
    DOOR_HEIGHT,
    Enclosure,
    ENCLOSURE_HEIGHTS,
    ENCLOSURES,
    isColor,
    ROOM_STYLES,
    SIGN_EMBLEMS,
    WALLPAPERS,
} from "../floor/CasinoMap";
import { clamp, distanceBetween } from "../floor/FloorGeometry";
import { STATION_KINDS } from "../floor/StationKinds";
import {
    addStation,
    areaIn,
    doorwayIn,
    MapEdit,
    MapPart,
    moveStation,
    removeWhole,
    stationIn,
    turnStation,
} from "./MapEdits";
import {
    bendSide,
    changeNook,
    changeRoom,
    cornersIn,
    divideSide,
    endsOf,
    fitRoom,
    moveCorner,
    removeCorner,
    removeSide,
    setSideLength,
    splitSide,
} from "./RoomEdits";
import { changeLook, LOOK_SCHEMES, LookColors, schemeOf } from "./RoomLooks";
import { sizeDoorway } from "./SharedWalls";

interface SettingBase {
    readonly label: string;
    /** What undo calls a change, before the name of the part. Without it, that comes from the label. */
    readonly step?: string;
}

interface NamedValue {
    readonly value: string;
    readonly label: string;
}

export type PartSetting =
    | (SettingBase & {
          readonly type: "number";
          readonly value: number;
          readonly unit: string;
          readonly set: (value: number) => CasinoMap;
      })
    | (SettingBase & { readonly type: "text"; readonly value: string; readonly set: (value: string) => CasinoMap })
    | (SettingBase & {
          readonly type: "choice";
          readonly value: string;
          readonly choices: readonly NamedValue[];
          readonly set: (value: string) => CasinoMap;
      })
    | (SettingBase & {
          readonly type: "color";
          /** Written as `#RRGGBB`. */
          readonly value: string;
          /** Colours that suit it, to offer before any others. */
          readonly suggestions: readonly NamedValue[];
          readonly set: (value: string) => CasinoMap;
      });

/** Something to do to a part besides moving it. */
export interface PartAction {
    readonly label: string;
    /** The key that does the same, as `KeyboardEvent.key` in lower case, with `ctrl+` before it if it needs that. */
    readonly key?: string;
    /** Null if it cannot be done. */
    readonly run: () => MapEdit;
}

const ENCLOSURE_NAMES = { walls: "Walls", hedge: "Hedge, outdoors", fence: "Fence, outdoors" } as const;
const WALLPAPER_NAMES = {
    starbursts: "Starbursts",
    diamonds: "Diamonds",
    stripes: "Stripes",
    plain: "Plain",
    damask: "Damask",
    "block-print": "Block Print",
    logs: "Logs",
    "paper-screens": "Paper Screens",
} as const;
const STYLE_NAMES = {
    googie: "Googie",
    "british-pub": "British Pub",
    "indian-court": "Indian Court",
    "log-cabin": "Log Cabin",
    "tea-house": "Tea House",
    garden: "Garden",
    elevator: "Elevator",
} as const;
/** What the cut-outs on the sign to a room show. */
const EMBLEM_NAMES = {
    stars: "Stars",
    elevator: "Elevator Arrows",
    cards: "Playing Cards",
    reels: "Slot Machine",
    poker: "Royal Flush",
    dice: "Dice and Wheel",
    concierge: "Bell and Key",
    darts: "Darts and Pint",
    pool: "Pool Balls",
    tea: "Lantern and Teapot",
    carrom: "Carrom Board",
    crokinole: "Crokinole and Pines",
    garden: "Boules and Sunflower",
} as const;
/** Darker than this, a room cannot be seen, and brighter, its colours wash out. */
const BRIGHTNESS = { least: 0.1, most: 3 };
const QUARTER_TURN = 90;
/** The space between a station and its copy, in metres. */
const COPY_GAP = 0.1;

/** What can be typed in for a part of the map. The page builds its panel from this, whatever the part is. */
export function settingsOf(map: CasinoMap, part: MapPart): PartSetting[] {
    const metres = (label: string, value: number, set: (value: number) => CasinoMap): PartSetting => ({
        type: "number",
        label,
        value,
        unit: "m",
        set,
    });
    const station = stationIn(map, part);
    if (station !== null) {
        const { id, x, z, heading } = station;
        return [
            metres("East", x, (value) => moveStation(map, id, { x: value, z })),
            metres("North", z, (value) => moveStation(map, id, { x, z: value })),
            { type: "number", label: "Facing", value: heading, unit: "°", set: (value) => turnStation(map, id, value) },
        ];
    }
    const doorway = doorwayIn(map, part);
    if (part.kind === "doorway" && doorway !== null) {
        return [
            metres("Width", doorway.width, (width) => sizeDoorway(map, part.index, { width })),
            metres("Height", doorway.height ?? DOOR_HEIGHT, (value) =>
                sizeDoorway(map, part.index, { height: unlessUsual(value, DOOR_HEIGHT) }),
            ),
        ];
    }
    const area = areaIn(map, part);
    if (area === null) {
        return [];
    }
    const { id } = area;
    const isNook = !("enclosure" in area);
    if (part.kind === "corner") {
        const { x, z } = area.outline[part.index];
        return [
            metres("East", x, (value) => moveCorner(map, id, part.index, { x: value, z })),
            metres("North", z, (value) => moveCorner(map, id, part.index, { x, z: value })),
        ];
    }
    if (part.kind === "side") {
        const [from, to] = endsOf(map, id, part.index);
        return [
            metres("Length", distanceBetween(from, to), (value) => setSideLength(map, id, part.index, value)),
            metres("Bend", from.bend ?? 0, (value) => bendSide(map, id, part.index, value)),
            ...(isNook ? [dividerSetting(map, id, part.index)] : []),
        ];
    }
    if (isNook) {
        return [
            { type: "text", label: "Name", value: area.name, set: (name) => changeNook(map, id, { name }) },
            // The ceiling of a nook is what sets it apart, so 0 stands for none.
            metres("Own Ceiling at (0 for None)", area.height ?? 0, (value) =>
                value < 0 ? map : changeNook(map, id, { height: value || undefined }),
            ),
            ...lookSettings(map, id, "walls"),
        ];
    }
    const room = area;
    const usualHeight = ENCLOSURE_HEIGHTS[room.enclosure];
    return [
        { type: "text", label: "Name", value: room.name, set: (name) => changeRoom(map, id, { name }) },
        {
            type: "choice",
            label: "Around It",
            value: room.enclosure,
            choices: ENCLOSURES.map((value) => ({ value, label: ENCLOSURE_NAMES[value] })),
            set: (value) => {
                const enclosure = ENCLOSURES.find((candidate) => candidate === value);
                return enclosure === undefined ? map : changeRoom(map, id, { enclosure, height: undefined });
            },
        },
        metres("Height", room.height ?? usualHeight, (value) =>
            changeRoom(map, id, { height: unlessUsual(value, usualHeight) }),
        ),
        ...lookSettings(map, id, room.enclosure),
    ];
}

/** The map only holds a height that is not the usual one. */
function unlessUsual(height: number, usual: number): number | undefined {
    return height === usual ? undefined : height;
}

function dividerSetting(map: CasinoMap, id: string, index: number): PartSetting {
    return {
        type: "choice",
        label: "Divider",
        value: cornersIn(map, id)[index].divider ? "low" : "",
        choices: [
            { value: "", label: "None" },
            { value: "low", label: "Low" },
        ],
        set: (value) => divideSide(map, id, index, value === "low"),
    };
}

/** How a room or nook looks. Outdoors there is no wallpaper or ceiling to choose. */
function lookSettings(map: CasinoMap, id: string, enclosure: Enclosure): PartSetting[] {
    const look = map.dressing.looks[id];
    const color = (label: string, key: keyof LookColors): PartSetting => ({
        type: "color",
        label,
        value: look[key],
        suggestions: LOOK_SCHEMES.map(({ name, colors }) => ({ value: colors[key], label: name })),
        set: (value) => (isColor(value) ? changeLook(map, id, { [key]: value.toUpperCase() }) : map),
    });
    const isIndoors = enclosure === "walls";
    const wallpaper: PartSetting = {
        type: "choice",
        label: "Wallpaper",
        value: look.wallpaper,
        choices: WALLPAPERS.map((value) => ({ value, label: WALLPAPER_NAMES[value] })),
        set: (value) => {
            const chosen = WALLPAPERS.find((candidate) => candidate === value);
            return chosen === undefined ? map : changeLook(map, id, { wallpaper: chosen });
        },
    };
    const style: PartSetting = {
        type: "choice",
        label: "Style",
        value: look.style,
        choices: ROOM_STYLES.map((value) => ({ value, label: STYLE_NAMES[value] })),
        set: (value) => {
            const chosen = ROOM_STYLES.find((candidate) => candidate === value);
            return chosen === undefined ? map : changeLook(map, id, { style: chosen });
        },
    };
    const emblem: PartSetting = {
        type: "choice",
        label: "Sign",
        value: look.emblem,
        choices: SIGN_EMBLEMS.map((value) => ({ value, label: EMBLEM_NAMES[value] })),
        set: (value) => {
            const chosen = SIGN_EMBLEMS.find((candidate) => candidate === value);
            return chosen === undefined ? map : changeLook(map, id, { emblem: chosen });
        },
    };
    return [
        style,
        emblem,
        {
            type: "choice",
            label: "Colour Scheme",
            value: schemeOf(look)?.name ?? "",
            choices: [
                { value: "", label: "Own Colours" },
                ...LOOK_SCHEMES.map(({ name }) => ({ value: name, label: name })),
            ],
            set: (value) => changeLook(map, id, LOOK_SCHEMES.find(({ name }) => name === value)?.colors ?? {}),
        },
        {
            type: "choice",
            label: "Copy Look From",
            step: "Copy a look to",
            value: "",
            choices: [
                { value: "", label: "Choose a Room…" },
                ...[...map.rooms, ...map.nooks]
                    .filter((area) => area.id !== id)
                    .map((area) => ({ value: area.id, label: area.name })),
            ],
            set: (value) => changeLook(map, id, map.dressing.looks[value] ?? {}),
        },
        ...(isIndoors ? [wallpaper, color("Walls", "wall"), color("Design", "motif")] : []),
        ...(isIndoors ? [] : [color(enclosure === "hedge" ? "Hedge" : "Fence", "wall")]),
        color(isIndoors ? "Carpet" : "Lawn", "carpetTint"),
        color("Neon", "neon"),
        ...(isIndoors ? [color("Ceiling", "ceiling"), color("Ceiling Stars", "ceilingMotif")] : []),
        color("Light", "light"),
        {
            type: "number",
            label: "Brightness",
            value: look.brightness,
            unit: "",
            set: (value) =>
                value > 0 ? changeLook(map, id, { brightness: clamp(value, BRIGHTNESS.least, BRIGHTNESS.most) }) : map,
        },
    ];
}

export function actionsOf(map: CasinoMap, part: MapPart): PartAction[] {
    const keeping = (changed: CasinoMap | null): MapEdit =>
        changed === null || changed === map ? null : { map: changed, selection: part };
    const dropping = (changed: CasinoMap): MapEdit => (changed === map ? null : { map: changed, selection: null });
    const remove = { label: "Delete", key: "delete" };
    if (part.kind === "corner") {
        return [{ ...remove, run: () => dropping(removeCorner(map, part.id, part.index)) }];
    }
    if (part.kind === "side") {
        return [
            { label: "Split", key: "s", run: () => keeping(splitSide(map, part.id, part.index)) },
            {
                label: "Straighten",
                run: () =>
                    (cornersIn(map, part.id)[part.index].bend ?? 0) === 0
                        ? null
                        : keeping(bendSide(map, part.id, part.index, 0)),
            },
            { ...remove, run: () => dropping(removeSide(map, part.id, part.index)) },
        ];
    }
    const whole: PartAction = { ...remove, run: () => removeWhole(map, part) };
    const station = stationIn(map, part);
    if (station !== null) {
        return [
            {
                label: "Turn",
                key: "r",
                run: () => keeping(turnStation(map, station.id, station.heading + QUARTER_TURN)),
            },
            { label: "Copy", key: "ctrl+d", run: () => copyStation(map, station.id) },
            whole,
        ];
    }
    return part.kind === "room"
        ? [{ label: "Fit to Neighbours", key: "f", run: () => keeping(fitRoom(map, part.id)) }, whole]
        : [whole];
}

/** Puts another station of the same kind beside one, on its players' right. */
function copyStation(map: CasinoMap, id: string): MapEdit {
    const station = map.stations.find((candidate) => candidate.id === id);
    if (station === undefined) {
        return null;
    }
    const { space } = STATION_KINDS[station.kind];
    const step = (space.shape === "table" ? space.length : space.side) + COPY_GAP;
    const angle = (station.heading * Math.PI) / 180;
    const place = { x: station.x + Math.cos(angle) * step, z: station.z - Math.sin(angle) * step };
    return addStation(map, station.kind, place, station.heading);
}
