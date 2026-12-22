import { FloorPoint, FloorRect } from "./FloorGeometry";
import { isStationKind, StationKindId } from "./StationKinds";

/** A room's colours, written as `#RRGGBB`, and its light. */
export interface RoomLook {
    readonly wall: string;
    /** The pattern on the wallpaper. */
    readonly motif: string;
    /** The lit line round the top of the walls, and the signs that lead here. */
    readonly neon: string;
    readonly carpetTint: string;
    readonly light: string;
    readonly brightness: number;
}

export interface MapRoom extends FloorRect {
    readonly id: string;
    readonly name: string;
    /** How much of each corner is cut off. */
    readonly cornerCut?: number;
}

/** An opening centred on a wall two rooms share. */
export interface MapDoorway extends FloorPoint {
    readonly width: number;
    /** The axis the wall runs along. */
    readonly along: "x" | "z";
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
    readonly doorways: readonly MapDoorway[];
    readonly stations: readonly MapStation[];
    /** What a season may replace. Nothing in here changes where a player can walk. */
    readonly dressing: {
        /** By room id. */
        readonly looks: Readonly<Record<string, RoomLook>>;
    };
}

/** Turns the contents of a map file of one version into the next version. */
type MapUpgrade = (file: object) => object;

/** The first one reads version 1. Adding one here raises the version that the game expects. */
const UPGRADES: readonly MapUpgrade[] = [];

/** @param part What is wrong, such as `room "card-pit"`. */
export function brokenMap(part: string, problem: string): Error {
    return new Error(`The casino map is broken: ${part} ${problem}.`);
}

/** Checks the contents of a map file of any version so far. Throws an error that says which part is wrong, and why. */
export function readCasinoMap(file: unknown, upgrades: readonly MapUpgrade[] = UPGRADES): CasinoMap {
    return readPart("the file", upgradeToLatest(file, upgrades), (part) => {
        part.number("version");
        const rooms = part.list("rooms", "room", readRoom);
        const repeated = rooms.find(({ id }, index) => rooms.findIndex((room) => room.id === id) < index);
        if (repeated !== undefined) {
            throw brokenMap(`room "${repeated.id}"`, "is in the list twice");
        }
        return {
            spawn: part.group("spawn", readSpot),
            rooms,
            doorways: part.list("doorways", "doorway", readDoorway),
            stations: part.list("stations", "station", readStation),
            dressing: part.group("dressing", (dressing) => ({
                looks: dressing.group("looks", (looks) => readLooks(looks, rooms)),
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

function readRoom(part: MapPart): MapRoom {
    const room = {
        id: part.text("id"),
        name: part.text("name"),
        minX: part.number("minX"),
        maxX: part.number("maxX"),
        minZ: part.number("minZ"),
        maxZ: part.number("maxZ"),
        ...(part.has("cornerCut") ? { cornerCut: part.size("cornerCut") } : {}),
    };
    if (room.minX >= room.maxX || room.minZ >= room.maxZ) {
        throw part.broken("needs minX below maxX, and minZ below maxZ");
    }
    return room;
}

function readDoorway(part: MapPart): MapDoorway {
    const along = part.text("along");
    if (along !== "x" && along !== "z") {
        throw part.broken('needs "x" or "z" for along');
    }
    return { x: part.number("x"), z: part.number("z"), width: part.size("width"), along };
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

/** Rooms and looks must match one to one, so that a misspelt room id is noticed. */
function readLooks(part: MapPart, rooms: readonly MapRoom[]): Record<string, RoomLook> {
    return Object.fromEntries(rooms.map(({ id }) => [id, part.group(id, readLook)]));
}

function readLook(part: MapPart): RoomLook {
    return {
        wall: part.color("wall"),
        motif: part.color("motif"),
        neon: part.color("neon"),
        carpetTint: part.color("carpetTint"),
        light: part.color("light"),
        brightness: part.size("brightness"),
    };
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

    public text(key: string): string {
        const value = this.take(key);
        if (typeof value !== "string" || value.trim() === "") {
            throw this.broken(`needs some text for ${key}`);
        }
        return value;
    }

    public color(key: string): string {
        const value = this.take(key);
        if (typeof value !== "string" || !/^#[0-9A-F]{6}$/i.test(value)) {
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
            throw this.broken(`needs a list of ${key}`);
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
