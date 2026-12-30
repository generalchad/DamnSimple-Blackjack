import { FLOOR_TICK_MS } from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import { PROTOCOL_VERSION } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { CLOSE_FLOOR_FULL } from "../ws/WsServer";
import { bootstrapGuest, serverBaseUrl, waitUntil } from "./e2eHelpers";
import {
    closeFloor,
    FIRST_TABLE,
    hasSeats,
    openSocket,
    sitDown,
    startFloor,
    waitForUpdate,
    walkIn,
} from "./floorHelpers";

jest.setTimeout(15_000);

/** In the entrance, in tenths of a metre. */
const INSIDE = { x: 0, z: -40, heading: 64, level: 0 };
const OUTSIDE = { x: 5_000, z: 5_000, heading: 0, level: 0 };

afterEach(closeFloor);

describe("walking the shared floor", () => {
    it("shows players each other as they arrive, walk, sit down and leave", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const bob = await walkIn(server);

        expect(bob.state.room).toBe(alice.state.room);
        expect(bob.state.visitors.map(({ id }) => id)).toEqual([alice.state.visitorId, bob.state.visitorId]);
        await waitForUpdate(alice, ({ changed }) => changed?.some(({ id }) => id === bob.state.visitorId) ?? false);

        const from = bob.client.mark();
        alice.client.send({ type: "floor_move", ...INSIDE });
        const { visitorId } = alice.state;
        const { moved } = await waitForUpdate(bob, (update) => update.moved !== undefined, from);
        expect(moved).toEqual([[visitorId, INSIDE.x, INSIDE.z, INSIDE.heading]]);

        alice.client.send({ type: "floor_move", ...INSIDE, level: 1 });
        await waitForUpdate(
            bob,
            ({ changed }) => changed?.some(({ id, level }) => id === visitorId && level === 1) ?? false,
        );

        alice.client.send({ type: "floor_sit", stationId: "slots-classic-1" });
        await waitForUpdate(
            bob,
            ({ changed }) => changed?.some((v) => v.id === visitorId && v.stationId === "slots-classic-1") ?? false,
        );
        alice.client.close();
        await waitForUpdate(bob, ({ left }) => left?.includes(visitorId) ?? false);
    });

    it("sends many moves within a tick as one", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const bob = await walkIn(server);
        const from = bob.client.mark();

        for (let step = 1; step <= 10; step += 1) {
            alice.client.send({ type: "floor_move", ...INSIDE, z: INSIDE.z - step });
        }
        await waitForUpdate(bob, ({ moved }) => moved?.[0][2] === INSIDE.z - 10, from);
        await new Promise((resolve) => setTimeout(resolve, 2 * FLOOR_TICK_MS));

        const updates = bob.client.messages.slice(from).filter(({ type }) => type === "floor_update");
        expect(updates.length).toBeLessThanOrEqual(2);
    });

    it("ignores a place outside the casino and a station that is not there", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const bob = await walkIn(server);
        const from = bob.client.mark();

        alice.client.send({ type: "floor_move", ...OUTSIDE });
        alice.client.send({ type: "floor_sit", stationId: "<b>hello</b>" });
        alice.client.send({ type: "floor_emote", emote: "wave" });
        await waitForUpdate(bob, ({ emotes }) => emotes?.length === 1, from);

        const seen = JSON.stringify(bob.client.messages.slice(from));
        expect(seen).not.toContain("hello");
        expect(seen).not.toContain(String(OUTSIDE.x));
    });

    it("lets a player use one emote at a time", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        for (const emote of ["cheers", "wave", "lucky_star"] as const) {
            alice.client.send({ type: "floor_emote", emote });
        }
        await waitForUpdate(alice, ({ emotes }) => emotes !== undefined);
        await new Promise((resolve) => setTimeout(resolve, 2 * FLOOR_TICK_MS));

        const sent = alice.client.messages.flatMap((m) => (m.type === "floor_update" ? (m.emotes ?? []) : []));
        expect(sent).toEqual([[alice.state.visitorId, "cheers"]]);
    });
});

describe("safety of the shared floor", () => {
    it("never tells a player another one's guest id", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const bob = await walkIn(server);
        await sitDown(alice, FIRST_TABLE);
        await waitForUpdate(bob, (update) => hasSeats(update, FIRST_TABLE, 1));

        expect(JSON.stringify(bob.client.messages)).not.toContain(alice.session.guestId);
        expect(JSON.stringify(alice.client.messages)).not.toContain(bob.session.guestId);
    });

    it("passes on no text and no field that it does not know", async () => {
        const server = await startFloor();
        const alice = await walkIn(server);
        const bob = await walkIn(server);
        const from = bob.client.mark();

        alice.client.sendRaw(JSON.stringify({ type: "floor_emote", emote: "secret words" }));
        alice.client.sendRaw(JSON.stringify({ type: "floor_chat", text: "secret words" }));
        alice.client.sendRaw(JSON.stringify({ type: "floor_move", ...INSIDE, name: "secret words" }));
        await waitForUpdate(bob, ({ moved }) => moved !== undefined, from);

        expect(JSON.stringify(bob.client.messages)).not.toContain("secret words");
    });

    it("limits how fast a player can send moves, and drops one who floods", async () => {
        const server = await startFloor({ messageRateLimit: { limit: 5, windowMs: 5_000 } });
        const alice = await walkIn(server);
        for (let step = 0; step < 40; step += 1) {
            alice.client.send({ type: "floor_move", ...INSIDE, x: step % 5 });
        }
        await alice.client.waitForType("action_error", ({ code }) => code === "RATE_LIMITED");
        expect((await alice.client.waitForClose()).reason).toBe("rate_limited");
        await waitUntil(() => server.wsServer.lobby.visitorCount === 0);
    });
});

describe("rooms", () => {
    it("opens another room once one has enough players, and lets a player back into theirs", async () => {
        const server = await startFloor({ env: { MAX_FLOOR_PLAYERS: "40" } });
        const walkers = await Promise.all(Array.from({ length: 25 }, () => walkIn(server)));
        const inRoom = (room: number) => walkers.filter(({ state }) => state.room === room);

        expect(inRoom(1)).toHaveLength(24);
        expect(inRoom(2)).toHaveLength(1);

        const [friend] = inRoom(1);
        const back = await walkIn(server, undefined, 1);
        expect(back.state.room).toBe(1);
        const newcomer = await walkIn(server);
        expect(newcomer.state.room).toBe(2);
        friend.client.close();
    });

    it("turns players away once the floor is full, but never one with a seat", async () => {
        const server = await startFloor({ env: { MAX_FLOOR_PLAYERS: "1" } });
        const seated = await walkIn(server);
        await sitDown(seated, FIRST_TABLE);

        const late = await openSocket(server, await bootstrapGuest(serverBaseUrl(server.port)));
        late.send({ type: "hello", protocolVersion: PROTOCOL_VERSION, floor: { room: null } });
        await late.waitForType("floor_full");
        expect((await late.waitForClose()).code).toBe(CLOSE_FLOOR_FULL);

        const back = await walkIn(server, seated.session);
        expect(await sitDown(back, FIRST_TABLE)).toBe([...server.registry.tables.keys()][0]);
    });

    it("tells a page whether there is a floor at all", async () => {
        const server = await startFloor({ env: { MAX_FLOOR_PLAYERS: "0" } });
        const response = await fetch(`${serverBaseUrl(server.port)}/api/session`, {
            method: "POST",
            headers: { Origin: "http://localhost:5555" },
        });
        expect(await response.json()).toMatchObject({ hasFloor: false });
    });
});
