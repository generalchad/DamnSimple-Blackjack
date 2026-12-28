import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
    FloorServerMessage,
    FloorUpdate,
    TablePlace,
} from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import { PROTOCOL_VERSION } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import type { RunningServer } from "../index";
import {
    bootstrapGuest,
    connectAndJoin,
    GuestSession,
    removeTempDir,
    serverBaseUrl,
    startTestServer,
    TestClient,
    TestServerOptions,
} from "./e2eHelpers";

export const FIRST_TABLE = "blackjack-1";
export const SECOND_TABLE = "blackjack-2";
export const CRAPS_TABLE = "craps-1";

/** Every socket a test opened, for `closeFloor` to close. */
export const openClients: TestClient[] = [];
const runningServers: RunningServer[] = [];
let directory: string | null = null;

/** Starts a server. A second one in the same test opens the same database, as a restart does. */
export async function startFloor(options: TestServerOptions = {}): Promise<RunningServer> {
    directory ??= mkdtempSync(join(tmpdir(), "dsb-floor-"));
    const server = await startTestServer(join(directory, "floor.sqlite"), options);
    runningServers.push(server);
    return server;
}

export async function closeFloor(): Promise<void> {
    for (const client of openClients.splice(0)) {
        client.terminate();
    }
    for (const server of runningServers.splice(0)) {
        await server.shutdown();
    }
    if (directory !== null) {
        removeTempDir(directory);
        directory = null;
    }
}

export type FloorState = Extract<FloorServerMessage, { type: "floor_state" }>;

export interface Walker {
    readonly client: TestClient;
    readonly session: GuestSession;
    readonly state: FloorState;
}

export async function openSocket(server: RunningServer, session: GuestSession): Promise<TestClient> {
    const client = await TestClient.connect({ port: server.port, cookieHeader: session.cookieHeader });
    openClients.push(client);
    return client;
}

export async function walkIn(server: RunningServer, known?: GuestSession, room: number | null = null): Promise<Walker> {
    const session = known ?? (await bootstrapGuest(serverBaseUrl(server.port)));
    const client = await openSocket(server, session);
    client.send({ type: "hello", protocolVersion: PROTOCOL_VERSION, floor: { room } });
    const state = await client.waitForType("floor_state");
    // Until the room has been told, a move would go out as part of the arrival.
    await client.waitForType(
        "floor_update",
        ({ changed }) => changed?.some(({ id }) => id === state.visitorId) ?? false,
    );
    return { client, session, state };
}

export async function sitDown({ client }: Walker, stationId: string, room: number | null = null): Promise<string> {
    const from = client.mark();
    client.send({ type: "join_station", stationId, room });
    const welcome = await client.waitForType("welcome", () => true, undefined, from);
    await client.waitForType("private_state", () => true, undefined, from);
    return welcome.tableId;
}

export async function refusalOf({ client }: Walker, stationId: string) {
    const from = client.mark();
    client.send({ type: "join_station", stationId, room: null });
    return client.waitForType("station_refused", () => true, undefined, from);
}

export function waitForUpdate({ client }: Walker, isWanted: (update: FloorUpdate) => boolean, from = 0) {
    return client.waitForType("floor_update", isWanted, undefined, from);
}

export function hasSeats(update: FloorUpdate, stationId: string, seatedCount: number): boolean {
    return (
        update.stations?.some((table) => table.stationId === stationId && table.seatedCount === seatedCount) ?? false
    );
}

export function placeOf(server: RunningServer, tableId: string): TablePlace | null | undefined {
    return server.registry.tables.get(tableId)?.place;
}

/** Fills a table with players from before the shared floor, who take any seat they are given. */
export async function fillTables(server: RunningServer, seats: number): Promise<void> {
    for (let index = 0; index < seats; index += 1) {
        const session = await bootstrapGuest(serverBaseUrl(server.port));
        openClients.push((await connectAndJoin(server.port, session)).client);
    }
}
