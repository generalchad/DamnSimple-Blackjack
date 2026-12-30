import { FloorServerMessage, StationActivity } from "../../multiplayer/FloorProtocol";
import { CLOSE_SESSION_REPLACED, PROTOCOL_VERSION, ServerMessage } from "../../multiplayer/Protocol";
import { FloorConnection, SeatRefusal, WantedPlace } from "../FloorConnection";
import { OnlineClient } from "../OnlineClient";
import { FakeSocket, FakeTimers, flushAsync, jsonResponse } from "./onlineFakes";

const TABLE: WantedPlace = { stationId: "blackjack-1", room: null };
const HELLO = { type: "hello", protocolVersion: PROTOCOL_VERSION, floor: { room: null } };
const JOIN = { type: "join_station", ...TABLE };
const WELCOME: ServerMessage = {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    guestId: "guest-1",
    tableId: "table-1",
    serverNowMs: 1_000,
};

function activity(seatedCount: number): StationActivity {
    return { stationId: "blackjack-1", seatedCount, maxSeats: 7, phase: "Betting" };
}

function floorState(overrides: Partial<Extract<FloorServerMessage, { type: "floor_state" }>> = {}): ServerMessage {
    return {
        type: "floor_state",
        guestId: "guest-1",
        room: 1,
        visitorId: 5,
        visitors: [],
        stations: [activity(2)],
        serverNowMs: 1_000,
        ...overrides,
    };
}

/** A page with a floor and, once `sit` is called, a table on it. `session` is what the server answers next. */
class Page {
    public session: Record<string, unknown> | null = { guestId: "guest-1", hasFloor: true };
    public readonly timers = new FakeTimers();
    public readonly sockets: FakeSocket[] = [];
    public readonly tableSockets: FakeSocket[] = [];
    public readonly refusals: SeatRefusal[] = [];
    public sessionCalls = 0;
    public readonly floor: FloorConnection;

    public constructor() {
        this.floor = new FloorConnection({
            serviceUrl: "https://game.example/mp",
            fetchFn: this.fetchFn,
            timers: this.timers,
            webSocketFactory: (url) => this.addSocket(this.sockets, url),
        });
    }

    public get socket(): FakeSocket {
        return this.sockets[this.sockets.length - 1];
    }

    /** The last lobby socket gets as far as the floor. */
    public async arrive(state = floorState()): Promise<void> {
        await flushAsync();
        this.socket.open();
        this.socket.receive(state);
        await flushAsync();
    }

    public async sit(place = TABLE): Promise<OnlineClient> {
        const client = new OnlineClient({
            serviceUrl: "https://game.example/mp",
            fetchFn: this.fetchFn,
            timers: this.timers,
            randomFn: () => 0,
            webSocketFactory: (url, session) =>
                this.floor.openTable(place, session, (refusal) => this.refusals.push(refusal)) ??
                this.addSocket(this.tableSockets, url),
        });
        await client.connect();
        await flushAsync();
        return client;
    }

    /** Lets time pass up to the next timer, whichever it is. */
    public async waitForTimer(): Promise<void> {
        this.timers.runNext();
        await flushAsync();
    }

    private readonly fetchFn = (async () => {
        this.sessionCalls += 1;
        return this.session === null ? jsonResponse({ error: "DOWN" }, 503) : jsonResponse(this.session);
    }) as typeof fetch;

    private addSocket(list: FakeSocket[], url: string): FakeSocket {
        const socket = new FakeSocket(url);
        list.push(socket);
        return socket;
    }
}

async function arrivedPage(): Promise<Page> {
    const page = new Page();
    void page.floor.start();
    await page.arrive();
    return page;
}

describe("the shared floor's connection", () => {
    it("says hello to the lobby and learns who sits where", async () => {
        const page = new Page();
        const onChange = jest.fn();
        page.floor.onActivityChange(onChange);
        expect(page.floor.getActivity("blackjack-1")).toBeNull();
        void page.floor.start();
        await page.arrive();
        expect(page.socket.url).toBe("wss://game.example/mp/ws");
        expect(page.socket.messages()).toEqual([HELLO]);
        expect(page.floor.getActivity("blackjack-1")).toEqual(activity(2));

        page.socket.receive({ type: "floor_update", stations: [activity(3)] });
        expect(page.floor.getActivity("blackjack-1")?.seatedCount).toBe(3);
        expect(onChange).toHaveBeenCalledTimes(2);

        page.socket.serverClose();
        expect(page.floor.getActivity("blackjack-1")).toBeNull();
        expect(onChange).toHaveBeenCalledTimes(3);
    });

    it.each([{ guestId: "guest-1" }, { guestId: "guest-1", hasFloor: false }])(
        "opens no socket when the server answers %j",
        async (session) => {
            const page = new Page();
            page.session = session;
            await page.floor.start();
            expect(page.sockets).toHaveLength(0);
            expect(page.timers.pendingCount()).toBe(0);
        },
    );

    it("tries again ever more slowly while the service is down", async () => {
        const page = new Page();
        page.session = null;
        await page.floor.start();
        for (let tries = 0; tries < 8; tries += 1) {
            await page.waitForTimer();
        }
        expect(page.timers.scheduledDelays).toEqual([
            1_000, 2_000, 4_000, 8_000, 15_000, 30_000, 60_000, 60_000, 60_000,
        ]);
    });

    it("returns to its room after a lost connection, and says again where the player is", async () => {
        const page = await arrivedPage();
        page.floor.reportPlace({ x: 1, z: 2 }, 0, 1);
        page.floor.reportSeat("slots-1");
        page.floor.reportCharacter("pit-boss");
        expect(page.socket.messages()).toContainEqual({ type: "floor_character", character: "pit-boss" });
        page.socket.serverClose();
        await page.waitForTimer();
        await page.arrive();
        expect(page.sockets).toHaveLength(2);
        expect(page.socket.messages()).toEqual([
            { ...HELLO, floor: { room: 1 } },
            { type: "floor_move", x: 10, z: 20, heading: 0, level: 1 },
            { type: "floor_character", character: "pit-boss" },
            { type: "floor_sit", stationId: "slots-1" },
        ]);
    });

    it("follows everybody else in the room, but not the player", async () => {
        const visitor = (id: number, x: number, stationId: string | null = null) => ({
            ...{ id, x, z: 0, heading: 0, level: 0 },
            look: id * 10,
            stationId,
        });
        const page = await arrivedPage();
        page.socket.receive(floorState({ visitors: [visitor(5, 0), visitor(6, 1), visitor(7, 2)] }));
        expect([...page.floor.visitors.keys()]).toEqual([6, 7]);

        page.socket.receive({
            type: "floor_update",
            changed: [visitor(8, 3), visitor(7, 2, "pool-1")],
            moved: [
                [5, 9, 9, 9],
                [6, 4, 5, 6],
            ],
        });
        expect(page.floor.visitors.get(6)).toMatchObject({ x: 4, z: 5, heading: 6, look: 60 });
        expect(page.floor.visitors.get(7)?.stationId).toBe("pool-1");
        page.socket.receive({ type: "floor_update", left: [6] });
        expect([...page.floor.visitors.keys()]).toEqual([7, 8]);

        page.socket.serverClose();
        expect(page.floor.visitors.size).toBe(0);
    });

    it("gives up when the browser drops the cookie, instead of leaving guests behind", async () => {
        const page = new Page();
        await page.floor.start();
        for (let sockets = 1; sockets < 3; sockets += 1) {
            page.socket.serverClose();
            await page.waitForTimer();
        }
        page.socket.serverClose();
        expect(page.sessionCalls).toBe(3);
        expect(page.timers.pendingCount()).toBe(0);
    });

    it("does not take the session back from another tab", async () => {
        const page = await arrivedPage();
        page.socket.serverClose(CLOSE_SESSION_REPLACED);
        expect(page.timers.pendingCount()).toBe(0);
    });

    it("stays quiet after a new release that this page is too old for", async () => {
        const page = new Page();
        await page.floor.start();
        page.socket.open();
        page.socket.receive({
            type: "version_mismatch",
            serverProtocolVersion: PROTOCOL_VERSION + 1,
            clientProtocolVersion: PROTOCOL_VERSION,
            serverNowMs: 1_000,
        });
        expect(page.socket.closeCalls).toHaveLength(1);
        expect(page.timers.pendingCount()).toBe(0);
    });

    it("sends only new places, and no more than four a second", async () => {
        const page = await arrivedPage();
        page.socket.sent.length = 0;
        for (let frame = 0; frame < 60; frame += 1) {
            page.floor.reportPlace({ x: frame / 10, z: 0 }, 0, 0);
            page.timers.advanceBy(1000 / 60);
        }
        const steps = page.socket.messages();
        expect(steps.length).toBeGreaterThanOrEqual(3);
        expect(steps.length).toBeLessThanOrEqual(4);

        page.timers.advanceBy(1_000);
        page.floor.reportPlace({ x: 5.9, z: 0 }, 0, 0);
        page.timers.advanceBy(1_000);
        page.floor.reportPlace({ x: 5.9, z: 0 }, 0, 0);
        expect(page.socket.sent).toHaveLength(steps.length + 1);
    });
});

describe("a table on the shared floor", () => {
    it("is played over the floor's own socket", async () => {
        const page = await arrivedPage();
        const client = await page.sit();
        expect(page.sockets).toHaveLength(1);
        expect(page.tableSockets).toHaveLength(0);
        expect(page.socket.messages()).toEqual([HELLO, JOIN]);

        page.socket.receive(WELCOME);
        expect(client.getConnectionStatus()).toBe("connected");
        client.sendAction((requestId) => ({ type: "visit_cashier", requestId, seatId: "seat-1" }));
        expect(page.socket.messages()[2]).toMatchObject({ type: "visit_cashier", seatId: "seat-1" });

        client.disconnect();
        expect(page.socket.messages()[3]).toEqual({ type: "leave_station" });
        expect(page.socket.closeCalls).toHaveLength(0);
    });

    it("waits for the floor when the player sits down first", async () => {
        const page = new Page();
        void page.floor.start();
        await page.sit();
        expect(page.sockets).toHaveLength(1);
        await page.arrive();
        expect(page.socket.messages()).toEqual([HELLO, JOIN]);
    });

    it("does not wait for the floor's next try to connect", async () => {
        const page = new Page();
        page.session = null;
        await page.floor.start();
        page.session = { guestId: "guest-1", hasFloor: true };
        await page.sit();
        expect(page.timers.pendingCount()).toBe(0);
        await page.arrive();
        expect(page.socket.messages()).toEqual([HELLO, JOIN]);
    });

    it("comes back by itself after a lost connection", async () => {
        const page = await arrivedPage();
        const client = await page.sit();
        page.socket.receive(WELCOME);
        page.socket.serverClose();
        expect(client.getConnectionStatus()).toBe("reconnecting");
        await page.waitForTimer();
        await page.waitForTimer();
        expect(page.sockets).toHaveLength(2);
        await page.arrive();
        expect(page.socket.messages()).toEqual([{ ...HELLO, floor: { room: 1 } }, JOIN]);
        page.socket.receive(WELCOME);
        expect(client.getConnectionStatus()).toBe("connected");
    });

    it("asks again when the table lets the player go, on the same socket", async () => {
        const page = await arrivedPage();
        const client = await page.sit();
        page.socket.receive(WELCOME);
        page.socket.receive({ type: "station_closed", code: 1011, reason: "internal_error" });
        expect(client.getConnectionStatus()).toBe("reconnecting");
        await page.waitForTimer();
        expect(page.socket.messages()).toEqual([HELLO, JOIN, JOIN]);
    });

    it("asks again when the server was too busy to read the request", async () => {
        const page = await arrivedPage();
        const client = await page.sit();
        page.socket.receive({
            type: "action_error",
            requestId: null,
            code: "RATE_LIMITED",
            message: "Too quick.",
            serverNowMs: 1_000,
        });
        expect(client.getConnectionStatus()).toBe("reconnecting");
        await page.waitForTimer();
        expect(page.socket.messageTypes().filter((type) => type === "join_station")).toHaveLength(2);
    });

    it("ignores what the table before it still had to say", async () => {
        const page = await arrivedPage();
        const client = await page.sit();
        page.socket.receive({ type: "private_state", state: { seatId: "old" } } as unknown as ServerMessage);
        expect(client.getPrivateState()).toBeNull();
    });

    it("passes on a refusal with the seat that the server offers instead", async () => {
        const page = await arrivedPage();
        const client = await page.sit();
        const offer = { room: 1, stationId: "blackjack-2" };
        const refusal = { type: "station_refused", reason: "full", message: "Full.", offer, serverNowMs: 1 } as const;
        page.socket.receive({ ...refusal, stationId: "blackjack-9" });
        expect(page.refusals).toEqual([]);
        page.socket.receive({ ...refusal, stationId: "blackjack-1" });
        expect(client.getConnectionStatus()).toBe("table_busy");
        expect(page.refusals).toEqual([{ reason: "full", offer }]);

        await page.sit(offer);
        expect(page.socket.messages().pop()).toEqual({ type: "join_station", ...offer });
    });

    it("moves the floor to the guest that the player has become", async () => {
        const page = await arrivedPage();
        page.session = { guestId: "guest-2", hasFloor: true };
        await page.sit();
        expect(page.sockets).toHaveLength(2);
        expect(page.sockets[0].closeCalls).toHaveLength(1);
        await page.arrive(floorState({ guestId: "guest-2" }));
        expect(page.socket.messageTypes()).toEqual(["hello", "join_station"]);
    });

    it("has a socket of its own while the floor is full, until there is a place again", async () => {
        const page = new Page();
        void page.floor.start();
        const client = await page.sit();
        page.socket.open();
        page.socket.receive({ type: "floor_full", serverNowMs: 1_000 });
        page.socket.serverClose(4004);
        expect(page.timers.scheduledDelays).toContain(60_000);
        await page.waitForTimer();
        expect(page.tableSockets).toHaveLength(1);
        page.tableSockets[0].open();
        page.tableSockets[0].receive(WELCOME);
        expect(client.getConnectionStatus()).toBe("connected");
        expect(page.tableSockets[0].messages()).toEqual([{ type: "hello", protocolVersion: PROTOCOL_VERSION }]);

        await page.waitForTimer();
        await page.arrive();
        await page.sit();
        expect(page.tableSockets).toHaveLength(1);
        expect(page.socket.messages()).toEqual([HELLO, JOIN]);
    });

    it.each([undefined, false])("has a socket of its own when the server has no floor", async (hasFloor) => {
        const page = new Page();
        page.session = { guestId: "guest-1", hasFloor };
        await page.sit();
        expect(page.sockets).toHaveLength(0);
        expect(page.tableSockets).toHaveLength(1);
    });
});
