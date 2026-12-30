import { distanceBetween, FloorPoint } from "./FloorGeometry";
import { outlineArea, OutlineCorner, outlineThrough } from "./FloorOutline";
import { isStationKind, StationKindId } from "./StationKinds";

/** The designs that wallpaper comes in. */
export const WALLPAPERS = [
    "starbursts",
    "diamonds",
    "stripes",
    "plain",
    "damask",
    "block-print",
    "logs",
    "paper-screens",
] as const;
export type Wallpaper = (typeof WALLPAPERS)[number];

/** How a room is built and fitted out, after the place that its games come from. */
export const ROOM_STYLES = [
    "googie",
    "british-pub",
    "indian-court",
    "log-cabin",
    "tea-house",
    "garden",
    "elevator",
] as const;
export type RoomStyle = (typeof ROOM_STYLES)[number];

/** The two large cut-outs at the ends of the sign to a room, after what is in there. */
export const SIGN_EMBLEMS = [
    "stars",
    "elevator",
    "cards",
    "reels",
    "poker",
    "dice",
    "concierge",
    "darts",
    "pool",
    "tea",
    "carrom",
    "crokinole",
    "garden",
] as const;

export type SignEmblem = (typeof SIGN_EMBLEMS)[number];

/** A room's style, its sign, its wallpaper, its colours, written as `#RRGGBB`, and its light. */
export interface RoomLook {
    /** Its floor, panelling, ceiling and signs. */
    readonly style: RoomStyle;
    readonly emblem: SignEmblem;
    readonly wallpaper: Wallpaper;
    readonly wall: string;
    /** What the wallpaper's design is painted in. */
    readonly motif: string;
    /** The line round the top of the walls, and the signs that lead here. Only Googie rooms light them. */
    readonly neon: string;
    readonly carpetTint: string;
    readonly ceiling: string;
    /** The starbursts, beams or tiles on the ceiling. */
    readonly ceilingMotif: string;
    readonly light: string;
    readonly brightness: number;
}

/** What goes round a room. A room with walls has a ceiling too; the others are outdoors, under the sky. */
export const ENCLOSURES = ["walls", "hedge", "fence"] as const;
export type Enclosure = (typeof ENCLOSURES)[number];

/** How high what goes round a room stands, in metres, unless the map says otherwise. Walls reach the ceiling. */
export const ENCLOSURE_HEIGHTS: Readonly<Record<Enclosure, number>> = { walls: 3.8, hedge: 1.3, fence: 1.1 };
export const DOOR_HEIGHT = 2.2;

export interface MapRoom {
    readonly id: string;
    readonly name: string;
    readonly enclosure: Enclosure;
    /** How high its walls, hedge or fence stand. Left out, it is as high as such a thing usually is. */
    readonly height?: number | undefined;
    readonly outline: readonly OutlineCorner[];
}

/** A corner of a nook, and whether a low divider stands on the side from it to the next corner. */
export interface NookCorner extends OutlineCorner {
    readonly divider?: boolean | undefined;
}

/** A part of a hall with a look of its own, such as the corner for the games of one region. */
export interface MapNook {
    /** No room or other nook has the same one. */
    readonly id: string;
    readonly name: string;
    /** How high a ceiling of its own hangs over it. Left out, it is open to the ceiling of the hall. */
    readonly height?: number | undefined;
    readonly outline: readonly NookCorner[];
}

/** An opening centred on a wall that two rooms share. */
export interface MapDoorway extends FloorPoint {
    readonly width: number;
    /** Left out, it is as high as a door. */
    readonly height?: number | undefined;
}

export interface MapSpot extends FloorPoint {
    /** The way a player faces here, in degrees clockwise from +Z. */
    readonly heading: number;
}

export interface MapStation extends MapSpot {
    /** Saved seats refer to it, so it must never be renamed or given to another station. */
    readonly id: string;
    readonly kind: StationKindId;
}

/** Everything about the casino that is not code, as it stands in the map file. Lengths are in metres. */
export interface CasinoMap {
    readonly spawn: MapSpot;
    readonly rooms: readonly MapRoom[];
    readonly nooks: readonly MapNook[];
    readonly doorways: readonly MapDoorway[];
    readonly stations: readonly MapStation[];
    /** What a season may replace. Nothing in here changes where a player can walk. */
    readonly dressing: {
        /** By the id of a room or nook. */
        readonly looks: Readonly<Record<string, RoomLook>>;
    };
}

/** Turns the contents of a map file of one version into the next version. It may be given a broken file. */
type MapUpgrade = (file: object) => object;

/** The first one reads version 1. Adding one here raises the version that the game expects. */
const UPGRADES: readonly MapUpgrade[] = [outlineRectangles];
/** The version that the game expects, and that the editor writes. */
export const MAP_VERSION = UPGRADES.length + 1;

/** In square metres. Anything less is a line, not a room. */
const SMALLEST_ROOM = 0.01;

/** Something wrong with a map that can be read. */
export interface MapProblem {
    /** What is wrong, such as `room "card-pit"`. */
    readonly part: string;
    readonly problem: string;
    /** Where to look for it. */
    readonly place: FloorPoint;
    /** False if the casino works as it is, and this is only worth a look. */
    readonly mustFix: boolean;
}

/** @param part What is wrong, such as `room "card-pit"`. */
export function brokenMap(part: string, problem: string): Error {
    return new Error(`The casino map is broken: ${part} ${problem}.`);
}

/** Checks the contents of a map file of any version so far. Throws an error that says which part is wrong, and why. */
export function readCasinoMap(file: unknown, upgrades: readonly MapUpgrade[] = UPGRADES): CasinoMap {
    return readPart("the file", upgradeToLatest(file, upgrades), (part) => {
        part.number("version");
        const rooms = part.list("rooms", "room", readRoom);
        // Maps from before there were nooks have none.
        const nooks = part.has("nooks") ? part.list("nooks", "nook", readNook) : [];
        const areas = [...rooms, ...nooks];
        const repeated = areas.find(({ id }, index) => areas.findIndex((area) => area.id === id) < index);
        if (repeated !== undefined) {
            throw brokenMap(`room "${repeated.id}"`, "is in the list twice");
        }
        return {
            spawn: part.group("spawn", readSpot),
            rooms,
            nooks,
            doorways: part.list("doorways", "doorway", readDoorway),
            stations: part.list("stations", "station", readStation),
            dressing: part.group("dressing", (dressing) => ({
                looks: dressing.group("looks", (looks) => readLooks(looks, areas)),
            })),
        };
    });
}

function upgradeToLatest(file: unknown, upgrades: readonly MapUpgrade[]): object {
    if (!isGroup(file)) {
        throw brokenMap("the file", "does not hold a map");
    }
    const { version } = file;
    const latest = upgrades.length + 1;
    if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
        throw brokenMap("the file", "does not say which version it is");
    }
    if (version > latest) {
        throw brokenMap("the file", `is version ${version}, but this game only reads up to version ${latest}`);
    }
    return upgrades.slice(version - 1).reduce<object>((older, upgrade) => upgrade(older), file);
}

/** Version 1 had only rooms with four straight walls along the axes, sometimes with the corners cut off. */
function outlineRectangles(file: object): object {
    const part = new MapPart("the file", file);
    return {
        ...file,
        version: 2,
        rooms: part.list("rooms", "room", readRectangle),
        doorways: part.list("doorways", "doorway", (doorway) => {
            doorway.oneOf("along", ["x", "z"]);
            return readDoorway(doorway);
        }),
    };
}

function readRectangle(part: MapPart): object {
    const [id, name] = [part.text("id"), part.text("name")];
    const [minX, maxX] = [part.number("minX"), part.number("maxX")];
    const [minZ, maxZ] = [part.number("minZ"), part.number("maxZ")];
    if (minX >= maxX || minZ >= maxZ) {
        throw part.broken("needs minX below maxX, and minZ below maxZ");
    }
    const cut = part.has("cornerCut") ? part.size("cornerCut") : 0;
    const corners = [
        { x: minX + cut, z: minZ },
        { x: maxX - cut, z: minZ },
        { x: maxX, z: minZ + cut },
        { x: maxX, z: maxZ - cut },
        { x: maxX - cut, z: maxZ },
        { x: minX + cut, z: maxZ },
        { x: minX, z: maxZ - cut },
        { x: minX, z: minZ + cut },
    ];
    // Without a cut, each corner is there twice.
    return { id, name, outline: corners.filter((_, index) => cut > 0 || index % 2 === 0) };
}

function readRoom(part: MapPart): MapRoom {
    const room = {
        id: part.text("id"),
        name: part.text("name"),
        enclosure: part.has("enclosure") ? part.oneOf("enclosure", ENCLOSURES) : ENCLOSURES[0],
        ...readHeight(part),
        outline: part.list("outline", "corner", readCorner),
    };
    checkOutline(part, room.outline);
    return room;
}

function readNook(part: MapPart): MapNook {
    const nook = {
        id: part.text("id"),
        name: part.text("name"),
        ...readHeight(part),
        outline: part.list("outline", "corner", (corner) => {
            const isDivided = corner.has("divider") && corner.flag("divider");
            return isDivided ? { ...readCorner(corner), divider: true } : readCorner(corner);
        }),
    };
    checkOutline(part, nook.outline);
    return nook;
}

function checkOutline(part: MapPart, outline: readonly OutlineCorner[]): void {
    outline.forEach((corner, index) => {
        const next = outline[(index + 1) % outline.length];
        const length = distanceBetween(corner, next);
        const side = `the side from corner ${index + 1}`;
        if (length === 0) {
            throw part.broken(`has two corners in one place, at ${corner.x}, ${corner.z}`);
        }
        if (Math.abs(corner.bend ?? 0) > length / 2 + 1e-6) {
            throw part.broken(`bends ${side} by more than half its length, ${length / 2}`);
        }
    });
    if (outline.length < 2 || outlineArea(outlineThrough(outline)) < SMALLEST_ROOM) {
        throw part.broken("has no floor inside its outline");
    }
}

function readCorner(part: MapPart): OutlineCorner {
    const corner = { x: part.number("x"), z: part.number("z") };
    return part.has("bend") ? { ...corner, bend: part.number("bend") } : corner;
}

function readDoorway(part: MapPart): MapDoorway {
    return { x: part.number("x"), z: part.number("z"), width: part.size("width"), ...readHeight(part) };
}

function readHeight(part: MapPart): { height?: number } {
    return part.has("height") ? { height: part.size("height") } : {};
}

function readSpot(part: MapPart): MapSpot {
    return { x: part.number("x"), z: part.number("z"), heading: part.number("heading") };
}

function readStation(part: MapPart): MapStation {
    const id = part.text("id");
    const kind = part.text("kind");
    if (!isStationKind(kind)) {
        throw part.broken(`is of an unknown kind, "${kind}"`);
    }
    return { id, kind, ...readSpot(part) };
}

/** Rooms and nooks must match looks one to one, so that a misspelt id is noticed. */
function readLooks(part: MapPart, areas: readonly { readonly id: string }[]): Record<string, RoomLook> {
    return Object.fromEntries(areas.map(({ id }) => [id, part.group(id, readLook)]));
}

function readLook(part: MapPart): RoomLook {
    // Maps from before a room could have its own style, sign, wallpaper design and ceiling had these.
    return {
        style: part.has("style") ? part.oneOf("style", ROOM_STYLES) : ROOM_STYLES[0],
        emblem: part.has("emblem") ? part.oneOf("emblem", SIGN_EMBLEMS) : SIGN_EMBLEMS[0],
        wallpaper: part.has("wallpaper") ? part.oneOf("wallpaper", WALLPAPERS) : "starbursts",
        wall: part.color("wall"),
        motif: part.color("motif"),
        neon: part.color("neon"),
        carpetTint: part.color("carpetTint"),
        ceiling: part.has("ceiling") ? part.color("ceiling") : "#0E1B22",
        ceilingMotif: part.has("ceilingMotif") ? part.color("ceilingMotif") : "#1D3640",
        light: part.color("light"),
        brightness: part.size("brightness"),
    };
}

export function isColor(text: string): boolean {
    return /^#[0-9A-F]{6}$/i.test(text);
}

function isGroup(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads one part of the file, and refuses it if anything in it was left unread, which is how a misspelling shows. */
function readPart<T>(name: string, value: unknown, read: (part: MapPart) => T): T {
    const part = new MapPart(name, value);
    const result = read(part);
    part.refuseLeftovers();
    return result;
}

class MapPart {
    private readonly unread: Map<string, unknown>;

    constructor(
        private readonly name: string,
        value: unknown,
    ) {
        if (!isGroup(value)) {
            throw this.broken("is missing, or is not written in { }");
        }
        this.unread = new Map(Object.entries(value));
    }

    public broken(problem: string): Error {
        return brokenMap(this.name, problem);
    }

    public has(key: string): boolean {
        return this.unread.has(key);
    }

    private take(key: string): unknown {
        const value = this.unread.get(key);
        this.unread.delete(key);
        return value;
    }

    public number(key: string): number {
        const value = this.take(key);
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw this.broken(`needs a number for ${key}`);
        }
        return value;
    }

    public size(key: string): number {
        const value = this.number(key);
        if (value <= 0) {
            throw this.broken(`needs a ${key} above 0`);
        }
        return value;
    }

    public flag(key: string): boolean {
        const value = this.take(key);
        if (typeof value !== "boolean") {
            throw this.broken(`needs true or false for ${key}`);
        }
        return value;
    }

    public text(key: string): string {
        const value = this.take(key);
        if (typeof value !== "string" || value.trim() === "") {
            throw this.broken(`needs some text for ${key}`);
        }
        return value;
    }

    public oneOf<T extends string>(key: string, choices: readonly T[]): T {
        const value = this.take(key);
        const choice = choices.find((candidate) => candidate === value);
        if (choice === undefined) {
            const names = choices.map((name) => `"${name}"`).join(", ");
            throw this.broken(`needs one of ${names} for ${key}`);
        }
        return choice;
    }

    public color(key: string): string {
        const value = this.take(key);
        if (typeof value !== "string" || !isColor(value)) {
            throw this.broken(`needs a colour like "#3FE0D0" for ${key}`);
        }
        return value;
    }

    public group<T>(key: string, read: (part: MapPart) => T): T {
        return readPart(`"${key}" in ${this.name}`, this.take(key), read);
    }

    /** @param what One entry of the list, to name it by if it is broken. */
    public list<T>(key: string, what: string, read: (part: MapPart) => T): T[] {
        const values = this.take(key);
        if (!Array.isArray(values)) {
            throw this.broken(`needs a list for ${key}`);
        }
        return values.map((value: unknown, index) => {
            const id = isGroup(value) && typeof value.id === "string" ? `"${value.id}"` : `number ${index + 1}`;
            return readPart(`${what} ${id}`, value, read);
        });
    }

    public refuseLeftovers(): void {
        const [unknown] = this.unread.keys();
        if (unknown !== undefined) {
            throw this.broken(`has something unknown in it, "${unknown}"`);
        }
    }
}
