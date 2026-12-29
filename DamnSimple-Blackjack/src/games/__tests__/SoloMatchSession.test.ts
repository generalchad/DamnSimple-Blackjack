import { PebbleMove, PebbleRules, PEBBLES, PEBBLES_SHOWN_MS, PebbleState } from "../../core/__tests__/pebbles";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import type { StorageBackend } from "../../core/storage/KeyValueStorage";
import { COMPUTER_THINKS_MS } from "../../multiplayer/TableTimes";
import { FakeTimers } from "../../online/__tests__/onlineFakes";
import { SoloMatchSession } from "../SoloMatchSession";

const ANSWER_MS = PEBBLES_SHOWN_MS + COMPUTER_THINKS_MS;

let saves: Map<string, string>;
let timers: FakeTimers;
let heard: string[];

function open(): SoloMatchSession<PebbleState, PebbleMove, PebbleRules> {
    const backend = {
        getItem: (key: string) => saves.get(key) ?? null,
        setItem: (key: string, value: string) => void saves.set(key, value),
        removeItem: (key: string) => void saves.delete(key),
    } as StorageBackend;
    const session = new SoloMatchSession(PEBBLES, new CasinoWalletStorage(() => backend), () => 0, timers);
    session.listen({
        onChange: () => undefined,
        onMove: ({ seatId, move, before, after }) => heard.push(`${seatId} ${move.take}: ${before.left}-${after.left}`),
        onRestore: () => heard.push("restore"),
        onRefuse: (message) => heard.push(message),
    });
    return session;
}

beforeEach(() => {
    saves = new Map();
    timers = new FakeTimers();
    heard = [];
});

it("plays a match against the computer, without a clock", () => {
    const session = open();
    expect(session.view).toMatchObject({ phase: "Waiting", seats: [{ computer: null }, { computer: "easy" }] });
    session.pressReady();
    expect(session.isOnTurn).toBe(true);
    timers.runFor(3_600_000);
    expect(session.move({ take: 3 })).toBe(true);
    expect(session.move({ take: 1 })).toBe(false);
    timers.runFor(ANSWER_MS);
    expect(heard).toEqual(["s-1 3: 10-7", "s-2 1: 7-6"]);
    session.move({ take: 9 });
    expect(heard.at(-1)).toBe("The rules do not allow that.");
});

it("goes on with a saved match, and with the computer's move if it was due", () => {
    const first = open();
    first.pressReady();
    first.move({ take: 2 });
    first.dispose();
    timers.runFor(60_000);
    expect(heard).toHaveLength(1);
    const second = open();
    timers.runFor(ANSWER_MS);
    expect(second.state).toMatchObject({ left: 7 });
    expect(second.canMove).toBe(true);
});

it("stops a match and keeps its rules and the computer's level", () => {
    const session = open();
    session.seatComputer(1, "hard");
    session.changeRules({ pile: 5 });
    session.pressReady();
    session.stopMatch();
    expect(session.view).toMatchObject({
        phase: "Waiting",
        rules: { pile: 5 },
        seats: [{ computer: null }, { computer: "hard" }],
        state: null,
    });
    session.pressReady();
    expect(session.state).toMatchObject({ left: 5 });
});

it.each(["nonsense", '{"game":"pebbles","version":9}', '{"game":"pebbles","version":1,"table":{}}'])(
    "begins anew when the save is %s",
    (saved) => {
        saves.set("dsCasino_round_pebbles", saved);
        expect(open().view).toMatchObject({ phase: "Waiting", state: null });
    },
);
