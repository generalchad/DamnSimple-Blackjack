import { FloorServerMessage, StationActivity } from "../../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import { lookOf } from "../FloorLobby";
import { EMOTE_INTERVAL_MS, FloorSocket, LobbyActor, Visitor } from "../LobbyActor";

class FakeSocket implements FloorSocket {
    public readonly received: FloorServerMessage[] = [];
    public isSlow = false;

    public constructor(public readonly guestId: string) {}

    public send(message: FloorServerMessage): void {
        this.received.push(message);
    }

    public sendText(text: string): void {
        this.received.push(JSON.parse(text) as FloorServerMessage);
    }

    public isBacklogged(): boolean {
        return this.isSlow;
    }
}

function setUp() {
    let nowMs = 0;
    let pending: (() => void) | null = null;
    const stations: StationActivity[] = [{ stationId: "table", seatedCount: 0, maxSeats: 7, phase: "Empty" }];
    const seats = new Map<string, number>();
    const room = new LobbyActor(1, {
        now: () => nowMs,
        scheduler: {
            set: (callback) => {
                pending = callback;
                return callback;
            },
            clear: () => {
                pending = null;
            },
        },
        readStations: () => [...stations],
        readSeat: (guestId) => seats.get(guestId) ?? null,
    });
    let nextId = 1;
    const enter = (): { visitor: Visitor; socket: FakeSocket } => {
        const socket = new FakeSocket(`guest-${nextId}`);
        const visitor: Visitor = {
            id: nextId++,
            look: 1,
            socket,
            spot: { x: 0, z: 0, heading: 0, level: 0 },
            stationId: null,
            character: null,
            seatIndex: null,
            lastEmoteMs: -Infinity,
            hasMissedUpdates: false,
        };
        room.enter(visitor);
        return { visitor, socket };
    };
    const tick = (): void => {
        const run = pending;
        pending = null;
        run?.();
    };
    const wait = (ms: number): void => {
        nowMs += ms;
    };
    return { room, stations, seats, enter, tick, wait, isWaiting: () => pending !== null };
}

it("rests while nothing happens", () => {
    const { room, enter, tick, isWaiting } = setUp();
    const { visitor, socket } = enter();
    tick();
    expect(isWaiting()).toBe(false);

    room.move(visitor, { x: 0, z: 0, heading: 0, level: 0 });
    room.sit(visitor, null);
    expect(isWaiting()).toBe(false);

    room.noteTableChange();
    const before = socket.received.length;
    tick();
    expect(socket.received).toHaveLength(before);
});

it("sends a table's news once", () => {
    const { room, stations, enter, tick } = setUp();
    const { socket } = enter();
    tick();
    stations[0] = { ...stations[0], seatedCount: 1, phase: "Betting" };
    room.noteTableChange();
    tick();
    expect(socket.received.at(-1)).toEqual({ type: "floor_update", stations: [stations[0]] });
    const count = socket.received.length;
    room.noteTableChange();
    tick();
    expect(socket.received).toHaveLength(count);
});

it("says who became another character, and who has which seat, once", () => {
    const { room, seats, enter, tick } = setUp();
    const { visitor, socket } = enter();
    tick();
    const plain = { id: visitor.id, look: 1, ...visitor.spot, stationId: null };
    expect(socket.received.at(-1)).toEqual({ type: "floor_update", changed: [plain] });
    room.dress(visitor, "pit-boss");
    tick();
    expect(socket.received.at(-1)).toEqual({ type: "floor_update", changed: [{ ...plain, character: "pit-boss" }] });

    seats.set("guest-1", 3);
    room.noteTableChange();
    tick();
    const seated = { ...plain, character: "pit-boss", seatIndex: 3 };
    expect(socket.received.at(-1)).toEqual({ type: "floor_update", changed: [seated] });
    const count = socket.received.length;
    room.dress(visitor, "pit-boss");
    room.noteTableChange();
    tick();
    expect(socket.received).toHaveLength(count);
});

it("sends the whole room to a player whose connection was slow", () => {
    const { room, enter, tick, isWaiting } = setUp();
    const slow = enter();
    const other = enter();
    tick();
    slow.socket.isSlow = true;
    const count = slow.socket.received.length;
    room.move(other.visitor, { x: 5, z: 0, heading: 0, level: 0 });
    tick();
    room.leave(other.visitor);
    tick();
    expect(slow.socket.received).toHaveLength(count);

    expect(isWaiting()).toBe(true);
    slow.socket.isSlow = false;
    tick();
    expect(slow.socket.received.at(-1)).toMatchObject({ type: "floor_state", visitors: [{ id: slow.visitor.id }] });
    expect(isWaiting()).toBe(false);
});

it("lets a player use an emote again after a while, and forgets it when they leave", () => {
    const { room, enter, tick, wait } = setUp();
    const { visitor } = enter();
    const { socket } = enter();
    room.emote(visitor, "wave");
    tick();
    wait(EMOTE_INTERVAL_MS);
    room.emote(visitor, "cheers");
    tick();
    expect(socket.received.at(-1)).toEqual({ type: "floor_update", emotes: [[visitor.id, "cheers"]] });

    wait(EMOTE_INTERVAL_MS);
    room.emote(visitor, "wave");
    room.leave(visitor);
    tick();
    expect(socket.received.at(-1)).toEqual({ type: "floor_update", left: [visitor.id] });
});

it("gives a guest the same look every time, in two bytes", () => {
    expect(lookOf("guest-a")).toBe(lookOf("guest-a"));
    expect(lookOf("guest-a")).not.toBe(lookOf("guest-b"));
    expect(lookOf("guest-a")).toBeLessThan(2 ** 16);
});
