import type { ServerMessage } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { bootstrapGuest, connectAndJoin, serverBaseUrl, waitUntil } from "./e2eHelpers";
import {
    closeFloor,
    CRAPS_TABLE,
    fillTables,
    FIRST_TABLE,
    hasSeats,
    openClients,
    placeOf,
    refusalOf,
    SECOND_TABLE,
    sitDown,
    startFloor,
    waitForUpdate,
    walkIn,
} from "./floorHelpers";

jest.setTimeout(15_000);

afterEach(closeFloor);

describe("sitting down at a table on the floor", () => {
    it("puts everyone who sits at one table together, and shows the room how many", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const bob = await walkIn(server);
        const carol = await walkIn(server);

        const first = await sitDown(alice, FIRST_TABLE);
        expect(await sitDown(bob, FIRST_TABLE)).toBe(first);
        expect(await sitDown(carol, SECOND_TABLE)).not.toBe(first);
        expect(placeOf(server, first)).toEqual({ room: alice.state.room, stationId: FIRST_TABLE });

        const watcher = await walkIn(server);
        const { stations } = watcher.state;
        expect(stations.filter(({ seatedCount }) => seatedCount > 0)).toEqual([
            expect.objectContaining({ stationId: FIRST_TABLE, seatedCount: 2, maxSeats: 7 }),
            expect.objectContaining({ stationId: SECOND_TABLE, seatedCount: 1, maxSeats: 7 }),
        ]);
        expect(stations).toContainEqual(
            expect.objectContaining({ stationId: CRAPS_TABLE, seatedCount: 0, maxSeats: 7 }),
        );
        // Tables on the other floors count too, and a pool table has two seats.
        expect(stations).toContainEqual(expect.objectContaining({ stationId: "pool-1", seatedCount: 0, maxSeats: 2 }));
    });

    it("keeps the socket open when a player leaves the table", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        await sitDown(alice, FIRST_TABLE);
        const { state } = await alice.client.waitForType("private_state");
        const { snapshot } = await alice.client.waitForType("snapshot");
        await waitForUpdate(alice, (update) => hasSeats(update, FIRST_TABLE, 1));

        alice.client.send({ type: "leave_table", requestId: "bye", roundId: snapshot.roundId, seatId: state.seatId });
        expect(await alice.client.waitForType("station_closed")).toMatchObject({ reason: "left_table" });
        await waitForUpdate(alice, (update) => hasSeats(update, FIRST_TABLE, 0));
        expect(server.wsServer.lobby.visitorCount).toBe(1);

        await sitDown(alice, SECOND_TABLE);
    });

    it("holds the seat of a player who lets go of the table, as for a lost connection", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const tableId = await sitDown(alice, FIRST_TABLE);
        alice.client.send({ type: "leave_station" });
        await waitUntil(() => server.registry.tables.get(tableId)?.seats[0].status === "disconnected");

        expect(await refusalOf(alice, SECOND_TABLE)).toMatchObject({
            reason: "seated_elsewhere",
            offer: { room: alice.state.room, stationId: FIRST_TABLE },
        });
        expect(await sitDown(alice, FIRST_TABLE)).toBe(tableId);
    });

    it("leaves the first tab at its table when a second tab opens the floor", async () => {
        const server = await startFloor();
        const first = await walkIn(server);
        const tableId = await sitDown(first, FIRST_TABLE);
        await walkIn(server, first.session);

        first.client.send({ type: "ping" });
        await first.client.waitForType("pong");
        expect(server.registry.tables.get(tableId)?.seats[0].status).toBe("occupied");
    });

    it("moves the seat to the tab that asks for it, and keeps the other tab on the floor", async () => {
        const server = await startFloor();
        const first = await walkIn(server);
        await sitDown(first, FIRST_TABLE);
        const second = await walkIn(server, first.session);
        await sitDown(second, FIRST_TABLE);

        await first.client.waitForType("session_replaced");
        await first.client.waitForType("station_closed");
        expect(server.wsServer.lobby.visitorCount).toBe(2);
    });

    it("offers another table when one is full, and takes the player to its room", async () => {
        const server = await startFloor();
        const hosts = await Promise.all(Array.from({ length: 15 }, () => walkIn(server)));
        for (const host of hosts.slice(0, 7)) {
            await sitDown(host, FIRST_TABLE);
        }
        const refused = await refusalOf(hosts[7], FIRST_TABLE);
        const { room } = hosts[7].state;
        expect(refused).toMatchObject({ reason: "full", offer: { room, stationId: SECOND_TABLE } });

        for (const host of hosts.slice(7, 14)) {
            await sitDown(host, SECOND_TABLE);
        }
        const last = hosts[14];
        const { offer } = await refusalOf(last, SECOND_TABLE);
        expect(offer).toEqual({ room: room + 1, stationId: FIRST_TABLE });

        const from = last.client.mark();
        const tableId = await sitDown(last, FIRST_TABLE, room + 1);
        expect(placeOf(server, tableId)).toEqual(offer);
        const moved = await last.client.waitForType("floor_state", () => true, undefined, from);
        expect(moved).toMatchObject({ room: room + 1, visitors: [expect.anything()] });
        await waitForUpdate(hosts[0], ({ left }) => left?.includes(last.state.visitorId) ?? false);
    });

    it("says that every table is busy when no more may open", async () => {
        const server = await startFloor({ env: { MAX_TABLES: "1", MAX_FLOOR_PLAYERS: "5" } });
        await fillTables(server, 7);
        const late = await walkIn(server);
        expect(await refusalOf(late, FIRST_TABLE)).toMatchObject({ reason: "busy", offer: null });
    });

    it.each(["baccarat-1", "nowhere"])("refuses a station without online tables: %s", async (stationId) => {
        const server = await startFloor();
        const alice = await walkIn(server);
        expect(await refusalOf(alice, stationId)).toMatchObject({ reason: "busy", offer: null });
        expect(server.registry.tables.size).toBe(0);
    });

    it("brings a player back to their room, table and seat after a restart", async () => {
        const first = await startFloor();
        const alice = await walkIn(first);
        await sitDown(alice, FIRST_TABLE, 3);
        await first.shutdown();

        const second = await startFloor();
        const back = await walkIn(second, alice.session);
        expect(back.state.room).toBe(3);
        expect(back.state.stations[0]).toMatchObject({ stationId: FIRST_TABLE, seatedCount: 1 });
        const from = back.client.mark();
        await sitDown(back, FIRST_TABLE);
        const { state } = await back.client.waitForType("private_state", () => true, undefined, from);
        expect(state.seatIndex).toBe(0);
    });

    it("undoes the seat and keeps the floor when the table cannot be saved", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const transaction = jest.spyOn(server.database, "transaction").mockImplementation(() => {
            throw new Error("disk full");
        });
        alice.client.send({ type: "join_station", stationId: FIRST_TABLE, room: null });
        expect(await alice.client.waitForType("station_closed")).toMatchObject({ code: 1011 });
        expect(server.registry.tables.size).toBe(0);
        transaction.mockRestore();

        await sitDown(alice, FIRST_TABLE);
    });
});

describe("a page from before the shared floor", () => {
    it("is still seated by its hello, and counts at the table it is given", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const tableId = await sitDown(alice, FIRST_TABLE);

        const old = await connectAndJoin(server.port, await bootstrapGuest(serverBaseUrl(server.port)));
        openClients.push(old.client);
        expect(old.welcome.tableId).toBe(tableId);
        await waitForUpdate(alice, (update) => hasSeats(update, FIRST_TABLE, 2));

        old.client.send({ type: "floor_emote", emote: "wave" });
        old.client.send({ type: "ping" });
        await old.client.waitForType("pong");
        const floorTypes = (messages: readonly ServerMessage[]) =>
            messages.filter(({ type }) => type.startsWith("floor"));
        expect(floorTypes(old.client.messages)).toEqual([]);
    });
});
