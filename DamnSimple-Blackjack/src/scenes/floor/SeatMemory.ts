import { FloorStation } from "../../casino/floor/FloorLayout";
import { KeyValueStorage } from "../../core/storage/KeyValueStorage";
import { TableMode } from "../../game/TableSession";
import { Logger } from "../../utils/Logger";

export interface Seat {
    readonly station: FloorStation;
    readonly mode: TableMode;
    /** The lobby room of a table that the server offered. Without one, it is the table in the player's own room. */
    readonly room?: number | null;
}

const KEY = "seat";

/** Remembers where a player sits, so that reloading the page puts them straight back there. */
export class SeatMemory {
    /** @param storage It should last as long as the browser tab, so that two tabs can sit at two tables. */
    constructor(
        private readonly storage: KeyValueStorage,
        private readonly stations: readonly FloorStation[],
    ) {}

    /** The seat a player was in, or null if they were on their feet or the table has gone. */
    public recall(): Seat | null {
        const saved = this.attempt(() => this.storage.getJSON<{ stationId?: unknown; mode?: unknown }>(KEY));
        const station = this.stations.find(({ id }) => id === saved?.stationId);
        const mode = saved?.mode;
        return station !== undefined && (mode === "solo" || mode === "online") ? { station, mode } : null;
    }

    public remember({ station, mode }: Seat): void {
        this.attempt(() => this.storage.setJSON(KEY, { stationId: station.id, mode }));
    }

    public forget(): void {
        this.attempt(() => this.storage.remove(KEY));
    }

    /** Some browsers refuse storage. The game plays on, and a reload then starts at the entrance. */
    private attempt<T>(action: () => T): T | null {
        try {
            return action();
        } catch (error) {
            Logger.warn("[SeatMemory] The browser refused storage:", error);
            return null;
        }
    }
}
