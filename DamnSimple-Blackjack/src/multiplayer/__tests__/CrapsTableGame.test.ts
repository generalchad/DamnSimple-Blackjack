import type { CrapsBets } from "../../games/craps/rules/CrapsBets";
import { DEFAULT_CRAPS_RULES } from "../../games/craps/rules/CrapsRules";
import { settleSeat } from "../../games/craps/rules/CrapsTableEngine";
import { CRAPS_TABLE_GAME } from "../CrapsTableGame";
import type { Toss } from "../../core/dice/Toss";
import { SimulatedTable, STARTING_CENTS } from "./simulatedTable";

const TOSS: Toss = { direction: 2, strength: 3 };
const BETTING_MS = 15_000;
const THROW_MS = 10_000;
const DISPLAY_MS = 4_000;
const GRACE_MS = 30_000;

/** The faces that the dice will show, two for each throw. */
let faces: number[];

function newTable(guests: readonly string[], maxSeats = 7) {
    const table = new SimulatedTable(CRAPS_TABLE_GAME, () => (faces.shift() as number) - 1, maxSeats);
    guests.forEach((guest) => table.sit(guest));
    return table;
}

type Table = ReturnType<typeof newTable>;

/** Closes betting as soon as everyone connected is ready. */
function closeBetting(table: Table): void {
    const present = table.table.seats.filter(({ status }) => status === "occupied");
    present.forEach(({ guestId }) => table.act(guestId as string, { type: "press_ready" }));
    table.tick();
}

function throwDice(table: Table, ...dice: [number, number]): void {
    faces.push(...dice);
    table.act(table.thrower as string, { type: "throw_dice", toss: TOSS });
}

/** Everyone bets the same on the come-out roll, and the shooter makes it a six. */
function setPoint(table: Table, guests: readonly string[], bets: CrapsBets = { pass: 10 }): void {
    guests.forEach((guest) => table.bet(guest, bets));
    closeBetting(table);
    throwDice(table, 2, 4);
}

const point = (table: Table) => table.table.state.point;

beforeEach(() => {
    faces = [];
});

afterEach(() => {
    expect(faces).toEqual([]);
});

describe("time to bet", () => {
    it("lasts 15 seconds, then gives a player with a bet the dice", () => {
        const table = newTable(["ann", "bob"]);
        table.bet("bob", { pass: 10 });

        table.wait(BETTING_MS - 1);
        expect(table.snapshot).toMatchObject({ phase: "Betting", thrower: null });
        table.wait(1);

        expect(table.snapshot.phase).toBe("Throwing");
        expect(table.thrower).toBe("bob");
    });

    it("ends once everyone connected is ready, without waiting for a player who dropped", () => {
        const table = newTable(["ann", "bob", "cat"]);
        table.bet("cat", { field: 5 });
        table.drop("cat");
        table.act("ann", { type: "press_ready" });
        table.tick();
        expect(table.snapshot.phase).toBe("Betting");

        table.act("bob", { type: "press_ready" });
        table.tick();

        expect(table.snapshot.phase).toBe("Throwing");
        expect(table.thrower).toBe("cat");
    });

    it("takes the seat of a player who sits out two rounds that others play", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann"]);
        faces.push(1, 1);
        table.wait(DISPLAY_MS + BETTING_MS + THROW_MS);
        expect(table.seatIdOf("bob")).not.toBeNull();

        faces.push(1, 1);
        table.wait(DISPLAY_MS + BETTING_MS + THROW_MS);
        expect(table.seatIdOf("bob")).toBeNull();
        expect(table.seatIdOf("ann")).not.toBeNull();
    });

    it("keeps the seat of a player who waits for company, however long nobody bets", () => {
        const table = newTable(["ann"]);
        table.wait(20 * BETTING_MS);
        expect(table.seatIdOf("ann")).not.toBeNull();
        expect(table.snapshot.phase).toBe("Betting");
    });

    it("goes on for a player who changes a bet after pressing Ready", () => {
        const table = newTable(["ann"]);
        table.bet("ann", { pass: 10 });
        table.act("ann", { type: "press_ready" });
        table.bet("ann", { pass: 20 });
        table.tick();

        expect(table.snapshot).toMatchObject({ phase: "Betting", seats: [{ isReady: false }] });
    });

    it("opens again without a throw when nobody has a bet, also when everyone is ready", () => {
        const table = newTable(["ann"]);
        table.act("ann", { type: "press_ready" });
        table.tick();
        expect(table.snapshot.roundId).toBe("r-1");

        table.wait(BETTING_MS);

        expect(table.snapshot).toMatchObject({ phase: "Betting", roundId: "r-2" });
        expect(table.snapshot.state.lastRound).toBeNull();
    });

    it("moves only the difference when bets change, and takes them down again", () => {
        const table = newTable(["ann"]);
        table.bet("ann", { pass: 10, field: 5 });
        expect(table.balanceOf("ann")).toBe(STARTING_CENTS - 1_500);
        table.bet("ann", { pass: 10, "place-6": 12 });
        expect(table.balanceOf("ann")).toBe(STARTING_CENTS - 2_200);
        table.bet("ann", {});
        expect([table.balanceOf("ann"), table.stakeOf("ann")]).toEqual([STARTING_CENTS, 0]);
    });

    it.each([
        [{ pass: 4 }, "BET_BELOW_MINIMUM"],
        [{ pass: 1_001 }, "INSUFFICIENT_FUNDS"],
        [{ come: 10 }, "ILLEGAL_ACTION"],
        [{ pass: 10, passOdds: 10 }, "ILLEGAL_ACTION"],
        [{ red: 10 }, "INVALID_MESSAGE"],
    ])("refuses %j and leaves the bets as they were", (bets, code) => {
        const table = newTable(["ann"]);
        table.bet("ann", { field: 5 });

        expect(table.bet("ann", bets)).toMatchObject({ ok: false, code });
        expect([table.balanceOf("ann"), table.stakeOf("ann")]).toEqual([STARTING_CENTS - 500, 500]);
    });

    it("refuses bets that arrive after betting closed, or in the next round", () => {
        const table = newTable(["ann"]);
        table.bet("ann", { pass: 10 });
        const late = { type: "place_bets", bets: { pass: 20 }, requestId: "q", roundId: "r-1", seatId: "s-1" } as const;
        closeBetting(table);
        expect(table.act("ann", late)).toMatchObject({ code: "WRONG_PHASE" });
        throwDice(table, 2, 4);
        expect(table.act("ann", late)).toMatchObject({ code: "STALE_ROUND" });
        expect(table.stakeOf("ann")).toBe(1_000);
    });

    it("gives players time to watch the dice before their time to bet runs", () => {
        const table = newTable(["ann"]);
        setPoint(table, ["ann"]);
        expect(table.snapshot.phaseDeadlineMs).toBe(table.nowMs + DISPLAY_MS + BETTING_MS);
    });
});

describe("the shooter", () => {
    it("keeps the dice after making the point, and passes them on after a seven", () => {
        const table = newTable(["ann", "bob", "cat"]);
        setPoint(table, ["ann", "cat"]);
        expect([table.thrower, point(table)]).toEqual(["ann", 6]);
        closeBetting(table);
        throwDice(table, 3, 3);
        expect([table.thrower, point(table)]).toEqual(["ann", null]);

        setPoint(table, ["ann", "cat"]);
        expect(table.thrower).toBe("ann");
        closeBetting(table);
        throwDice(table, 3, 4);
        expect([table.thrower, point(table)]).toEqual([null, null]);

        table.bet("ann", { pass: 10 });
        table.bet("cat", { pass: 10 });
        closeBetting(table);
        expect(table.thrower).toBe("cat");
        throwDice(table, 3, 4);
        expect(table.thrower).toBe("cat");
    });

    it("keeps the dice on a point without a bet, but needs one for the next come-out roll", () => {
        const table = newTable(["ann", "bob"]);
        table.bet("ann", { field: 5 });
        table.bet("bob", { pass: 10 });
        closeBetting(table);
        throwDice(table, 2, 4);
        closeBetting(table);
        expect([table.thrower, table.stakeOf("ann")]).toEqual(["ann", 0]);
        throwDice(table, 2, 4);

        table.bet("bob", { pass: 10 });
        closeBetting(table);

        expect(table.thrower).toBe("bob");
        throwDice(table, 5, 6);
    });

    it("is the only one who can pick up and throw the dice", () => {
        const table = newTable(["ann", "bob"]);
        table.bet("ann", { pass: 10 });
        expect(table.act("ann", { type: "throw_dice", toss: TOSS })).toMatchObject({ code: "WRONG_PHASE" });
        closeBetting(table);

        expect(table.act("bob", { type: "pick_up_dice" })).toMatchObject({ code: "NOT_YOUR_TURN" });
        expect(table.act("bob", { type: "throw_dice", toss: TOSS })).toMatchObject({ code: "NOT_YOUR_TURN" });
        table.act("ann", { type: "pick_up_dice" });

        expect(table.events).toMatchObject([{ type: "thrower_changed", thrower: { seatId: "s-1", isHolding: true } }]);
        throwDice(table, 2, 4);
        expect(table.events[0]).toMatchObject({ type: "round_played", toss: TOSS, state: { point: 6 } });
        expect(table.snapshot.thrower).toEqual({ seatId: "s-1", isHolding: false });
    });

    it("throws the same dice whatever the toss", () => {
        const results = [
            { direction: -4, strength: 1 },
            { direction: 0, strength: 5 },
            { direction: 4, strength: 2 },
        ].map((toss) => {
            const table = newTable(["ann"]);
            table.bet("ann", { pass: 10 });
            closeBetting(table);
            faces.push(5, 3);
            table.act("ann", { type: "throw_dice", toss });
            return table.snapshot.state;
        });

        expect(results[0].lastRound).toMatchObject({ dice: [5, 3] });
        expect(results[1]).toEqual(results[0]);
        expect(results[2]).toEqual(results[0]);
    });

    it("has 10 seconds, and is thrown for without losing a bet or the dice", () => {
        const table = newTable(["ann"]);
        table.bet("ann", { pass: 10 });
        closeBetting(table);
        table.act("ann", { type: "pick_up_dice" });
        table.wait(THROW_MS - 1);
        expect(table.snapshot.phase).toBe("Throwing");

        faces.push(2, 4);
        table.wait(1);

        expect(table.events[0]).toMatchObject({ type: "round_played", toss: null });
        expect([table.thrower, point(table), table.stakeOf("ann")]).toEqual(["ann", 6, 1_000]);
    });

    it("is thrown for just the same after dropping, and is still the shooter on return", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        table.drop("ann");
        closeBetting(table);
        expect(table.thrower).toBe("ann");

        faces.push(1, 1);
        table.wait(THROW_MS);
        table.sit("ann");
        closeBetting(table);

        expect(table.thrower).toBe("ann");
        throwDice(table, 3, 3);
        expect(table.balanceOf("ann")).toBe(STARTING_CENTS + 1_000);
    });

    it("hands on the dice at once by leaving, while the point stays", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        closeBetting(table);
        table.wait(THROW_MS - 1_000);
        table.leave("ann");

        expect([table.thrower, point(table)]).toEqual(["bob", 6]);
        expect(table.snapshot.phaseDeadlineMs).toBe(table.nowMs + THROW_MS);
        throwDice(table, 3, 3);
        expect([table.seatIdOf("ann"), table.balanceOf("ann")]).toEqual([null, STARTING_CENTS + 1_000]);
        expect(table.balanceOf("bob")).toBe(STARTING_CENTS + 1_000);
    });

    it("hands on the dice by leaving between rolls too", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        table.leave("ann");
        expect([table.thrower, point(table)]).toEqual([null, 6]);
        closeBetting(table);
        expect(table.thrower).toBe("bob");
        throwDice(table, 3, 4);
    });

    it("leaves the dice to the table when only players who left have bets", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann"]);
        closeBetting(table);
        table.leave("ann");
        expect([table.snapshot.phase, table.thrower]).toEqual(["Throwing", null]);

        faces.push(3, 3);
        table.wait(THROW_MS);

        expect([table.seatIdOf("ann"), table.balanceOf("ann")]).toEqual([null, STARTING_CENTS + 1_000]);
    });

    it("goes back to betting when the last bet leaves the table with its player", () => {
        const table = newTable(["ann", "bob"]);
        table.bet("ann", { field: 5 });
        closeBetting(table);
        table.leave("ann");

        expect(table.snapshot).toMatchObject({ phase: "Betting", thrower: null, seats: [{ seatIndex: 1 }] });
        expect(table.balanceOf("ann")).toBe(STARTING_CENTS);
    });
});

describe("a player who drops", () => {
    it("keeps the seat and the bets during the grace, and can go on betting on return", () => {
        const table = newTable(["ann", "bob"]);
        table.bet("ann", { pass: 10 });
        table.drop("ann");
        table.wait(BETTING_MS - 1);
        const seatId = table.seatIdOf("ann");
        expect(table.sit("ann")).toMatchObject({ ok: true, isReconnect: true, seatId, replacedConnectionId: null });

        expect(table.bet("ann", { pass: 20 }).ok).toBe(true);
        expect(table.stakeOf("ann")).toBe(2_000);
    });

    it("loses a seat without bets after 30 seconds, and not before", () => {
        const table = newTable(["ann", "bob"]);
        table.bet("bob", { pass: 10 });
        table.drop("ann");
        table.wait(BETTING_MS);
        throwDice(table, 2, 4);
        table.wait(GRACE_MS - BETTING_MS - 1);
        expect(table.statusOf("ann")).toBe("disconnected");
        table.wait(1);
        expect(table.statusOf("ann")).toBeNull();
    });

    it("keeps the seat after the grace for as long as a bet is undecided", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        table.drop("ann");
        faces.push(1, 1, 2, 2, 4, 4, 1, 2);
        table.wait(4 * (DISPLAY_MS + BETTING_MS + THROW_MS));
        expect([table.statusOf("ann"), table.stakeOf("ann")]).toEqual(["disconnected", 1_000]);

        table.sit("ann");
        expect(table.statusOf("ann")).toBe("occupied");
        closeBetting(table);
        throwDice(table, 3, 3);

        expect(table.balanceOf("ann")).toBe(STARTING_CENTS + 1_000);
        expect(table.statusOf("ann")).toBe("occupied");
    });

    it("is paid and gives up the seat once the dice decide the last bet after the grace", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        table.drop("ann");
        faces.push(1, 1, 3, 3);
        table.wait(2 * (DISPLAY_MS + BETTING_MS + THROW_MS));

        expect([table.statusOf("ann"), table.balanceOf("ann")]).toEqual([null, STARTING_CENTS + 1_000]);
        expect(table.statusOf("bob")).toBe("occupied");
    });

    it("has every bet played out when the whole table has dropped, and then the table closes", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        table.drop("ann");
        table.drop("bob");
        faces.push(1, 1, 2, 2, 3, 4);
        table.wait(3 * (DISPLAY_MS + BETTING_MS + THROW_MS));

        expect(table.snapshot).toMatchObject({ phase: "Empty", seats: [] });
        expect(table.balanceOf("ann")).toBe(STARTING_CENTS - 1_000);
        const { emptyCloseDeadlineMs, emptyCloseTimerId } = table.table;
        expect([emptyCloseDeadlineMs, emptyCloseTimerId]).toEqual([table.nowMs + 60_000, table.table.seq]);
        expect(CRAPS_TABLE_GAME.advanceTimers(table.table, table.nowMs + 60_000, () => 0)).toMatchObject({
            shouldCloseTable: true,
        });
    });

    it("finds betting open on return to a table where nobody was left", () => {
        const table = newTable(["ann"]);
        table.drop("ann");
        table.wait(BETTING_MS);
        expect(table.snapshot).toMatchObject({ phase: "Idle", phaseDeadlineMs: null });
        table.sit("ann");
        expect(table.snapshot).toMatchObject({ phase: "Betting", phaseDeadlineMs: table.nowMs + BETTING_MS });
    });

    it("is not dropped when an older connection closes after a new one took over", () => {
        const table = newTable(["ann"]);
        expect(table.sit("ann")).toMatchObject({ isReconnect: true, replacedConnectionId: "c-1" });
        CRAPS_TABLE_GAME.markDisconnected(table.table, "ann", "c-1", table.nowMs);
        expect(table.statusOf("ann")).toBe("occupied");
    });
});

describe("leaving and staying", () => {
    it("gives back what can be taken down, plays out the rest and pays its win", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        table.bet("ann", { pass: 10, passOdds: 20, come: 10, "place-8": 12 });
        expect(table.privateState("ann").legalActions).toMatchObject({ canLeave: true, leaveRequiresWarning: true });
        table.leave("ann");
        expect([table.statusOf("ann"), table.stakeOf("ann")]).toEqual(["leaving", 1_000]);
        expect(table.balanceOf("ann")).toBe(STARTING_CENTS - 1_000);
        expect(table.privateState("ann").legalActions).toMatchObject({ canBet: false, canLeave: false });
        expect(table.leave("ann")).toMatchObject({ ok: true, events: [] });

        closeBetting(table);
        throwDice(table, 3, 3);

        expect([table.statusOf("ann"), table.balanceOf("ann")]).toEqual([null, STARTING_CENTS + 1_000]);
    });

    it("lets a player who left with bets in play sit down again", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        table.leave("ann");
        table.drop("ann");
        expect(table.statusOf("ann")).toBe("leaving");
        table.sit("ann");
        expect([table.statusOf("ann"), table.stakeOf("ann")]).toEqual(["occupied", 1_000]);
    });

    it("gives the seat of an idle player away after two windows, unless they have chips in play or press Ready", () => {
        const table = newTable(["ann", "bob", "cat"]);
        setPoint(table, ["ann"]);
        for (let round = 0; round < 2; round += 1) {
            table.act("cat", { type: "press_ready" });
            table.wait(DISPLAY_MS + BETTING_MS);
            throwDice(table, 1, 1);
        }
        expect(["ann", "bob", "cat"].map((guest) => table.statusOf(guest))).toEqual(["occupied", null, "occupied"]);
    });

    it("holds the seat of a player at the Cashier for a minute, without waiting for them", () => {
        const table = newTable(["ann", "bob"]);
        table.bet("bob", { pass: 10 });
        const seatId = table.seatIdOf("ann") as string;
        table.act("ann", { type: "visit_cashier", requestId: "q", seatId });
        expect(table.privateState("ann").cashierUntilMs).toBe(table.nowMs + 60_000);
        table.drop("ann");
        closeBetting(table);
        expect(table.thrower).toBe("bob");
        throwDice(table, 5, 6);

        table.wait(1_000);
        expect(table.statusOf("ann")).toBe("reserved");
        table.sit("ann");
        expect(table.statusOf("ann")).toBe("occupied");
        table.act("ann", { type: "visit_cashier", requestId: "q", seatId });
        table.leave("bob");
        table.wait(60_000);
        expect(table.statusOf("ann")).toBeNull();
    });

    it("refuses a new player while every seat is taken, and seats them with nobody's bets once one is free", () => {
        const table = newTable(["ann", "bob"], 2);
        setPoint(table, ["ann", "bob"]);
        table.leave("ann");
        expect(table.sit("cat")).toMatchObject({ ok: false, code: "TABLE_BUSY" });
        closeBetting(table);
        throwDice(table, 3, 4);

        expect(table.sit("cat")).toMatchObject({ ok: true, seatIndex: 0, isReconnect: false, seatId: "s-3" });
        expect(table.stakeOf("cat")).toBe(0);
    });
});

describe("a restart of the service", () => {
    it("keeps the point, the bets, the shooter and the rules, and gives everyone time to return", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        closeBetting(table);
        table.table.rules = { ...DEFAULT_CRAPS_RULES, fieldTriple: "two" };
        table.restart(120_000);

        expect([table.statusOf("ann"), table.statusOf("bob")]).toEqual(["disconnected", "disconnected"]);
        table.wait(GRACE_MS - 1);
        table.sit("ann");
        expect([table.thrower, point(table), table.stakeOf("ann")]).toEqual(["ann", 6, 1_000]);
        expect(table.snapshot.rules).toMatchObject({ fieldTriple: "two" });
        throwDice(table, 3, 3);

        expect(table.balanceOf("ann")).toBe(STARTING_CENTS + 1_000);
        expect(table.balanceOf("bob")).toBe(STARTING_CENTS + 1_000);
    });

    it("pays back bets that the game no longer allows, once, and plays on", () => {
        const table = newTable(["ann", "bob"]);
        setPoint(table, ["ann", "bob"]);
        closeBetting(table);
        table.restart(1_000, (json) => json.replace('"point":6', '"point":7'));
        table.sit("ann");
        expect(CRAPS_TABLE_GAME.getLiveStakeCents(table.table, "ann")).toBe(1_000);
        table.tick();
        table.tick();

        expect([table.balanceOf("ann"), table.balanceOf("bob")]).toEqual([STARTING_CENTS, STARTING_CENTS]);
        expect(table.snapshot).toMatchObject({ phase: "Betting", state: { point: null, bets: {} } });
    });

    it.each([
        ["another game", (json: string) => json.replace('"game":"craps"', '"game":"baccarat"')],
        ["another version", (json: string) => json.replace('"version":1', '"version":9')],
        ["a seat that is half taken", (json: string) => json.replace('"guestId":"ann"', '"guestId":null')],
        ["a missing seat", (json: string) => json.replace('"seatIndex":1', '"seatIndex":4')],
        ["a shooter beyond the seats", (json: string) => json.replace(/"throwerIndex":\d/, '"throwerIndex":7')],
        ["an unknown phase", (json: string) => json.replace('"phase":"Betting"', '"phase":"Dealing"')],
        ["bets of nobody", (json: string) => json.replace('"seatId":"s-1"', '"seatId":"s-9"')],
    ])("refuses a saved table with %s", (_name, change) => {
        const table = newTable(["ann"]);
        table.bet("ann", { pass: 10 });
        const json = CRAPS_TABLE_GAME.serialize(table.table);
        expect(change(json)).not.toBe(json);
        expect(() => CRAPS_TABLE_GAME.deserialize(change(json), () => 0)).toThrow("Invalid table snapshot");
    });
});

describe("what a player is told", () => {
    it("says what they can do now, and when chips are on their way", () => {
        const table = newTable(["ann"]);
        expect(table.privateState("ann")).toMatchObject({
            seatId: "s-1",
            balanceCents: STARTING_CENTS,
            runnerAvailableAtMs: null,
            legalActions: { canBet: true, canPressReady: true, canThrow: false, leaveRequiresWarning: false },
        });
        table.bet("ann", { field: 1_000 });
        expect(table.privateState("ann")).toMatchObject({
            runnerAvailableAtMs: null,
            legalActions: { canResetChips: false },
        });
        closeBetting(table);
        expect(table.privateState("ann").legalActions).toMatchObject({ canBet: false, canThrow: true });
        throwDice(table, 2, 4);
        expect(table.privateState("ann")).toMatchObject({
            balanceCents: 0,
            runnerAvailableAtMs: table.nowMs,
            legalActions: { canResetChips: true },
        });
    });

    it("refuses actions of strangers, for another seat, and of another game", () => {
        const table = newTable(["ann"]);
        expect(table.bet("zoe", { pass: 10 })).toMatchObject({ code: "NOT_SEATED" });
        expect(table.drop("zoe")).toMatchObject({ code: "NOT_SEATED" });
        expect(() => table.privateState("zoe")).toThrow("not seated");
        const ids = { requestId: "q", roundId: "r-1", handId: "h-1" };
        expect(table.act("ann", { type: "hit", ...ids, seatId: "s-2" })).toMatchObject({ code: "NOT_SEAT_OWNER" });
        expect(table.act("ann", { type: "hit", ...ids, seatId: "s-1" })).toMatchObject({ code: "ILLEGAL_ACTION" });
    });
});

describe("a long evening", () => {
    /** A small generator, so that a failure can be repeated. */
    function seeded(seed: number): (maxExclusive: number) => number {
        let state = seed;
        return (maxExclusive) => {
            state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
            return Math.floor((state / 2_147_483_648) * maxExclusive);
        };
    }

    it.each([1, 2, 3, 4])("conserves every cent while players come, bet, drop, leave and throw (%i)", (seed) => {
        const pick = seeded(seed);
        const table = new SimulatedTable(CRAPS_TABLE_GAME, pick, 3);
        const guests = ["ann", "bob", "cat", "dan"];
        const won = new Map(guests.map((guest) => [guest, 0]));
        const menu: CrapsBets[] = [
            { pass: 10 },
            { pass: 10, passOdds: 20 },
            { dontPass: 15, field: 5 },
            { "place-6": 12, "place-8": 12, anySeven: 5 },
            { pass: 10, come: 10 },
            { dontPass: 15, dontCome: 10 },
            {},
        ];
        let rounds = 0;
        const guestOf = new Map<string, string>();
        const settleLastRound = (): void => {
            const { lastRound } = table.table.state;
            const isNew = table.events.some(({ type }) => type === "round_played");
            if (lastRound === null || !isNew) {
                return;
            }
            rounds += 1;
            for (const seatId of Object.keys(lastRound.bets)) {
                const { results } = settleSeat(lastRound, seatId, DEFAULT_CRAPS_RULES);
                const guest = guestOf.get(seatId) as string;
                for (const { payoutCents, stakeCents, keptCents } of Object.values(results)) {
                    won.set(guest, (won.get(guest) as number) + payoutCents + keptCents - stakeCents);
                }
            }
        };

        for (let step = 0; step < 1_500; step += 1) {
            const guest = guests[pick(guests.length)];
            const isSeated = table.statusOf(guest) !== null;
            table.events = [];
            switch (pick(9)) {
                case 0:
                    table.sit(guest);
                    break;
                case 1:
                    if (isSeated) {
                        table.drop(guest);
                    }
                    break;
                case 2:
                    if (pick(4) === 0) {
                        table.leave(guest);
                    }
                    break;
                case 3:
                case 4: {
                    const seatId = table.seatIdOf(guest) ?? "none";
                    const lying = table.table.state.bets[seatId] ?? {};
                    table.bet(guest, { ...lying, ...menu[pick(menu.length)] });
                    break;
                }
                case 5:
                    table.act(guest, { type: "press_ready" });
                    break;
                case 6:
                    table.act(table.thrower ?? guest, { type: "throw_dice", toss: TOSS });
                    break;
                default:
                    // Never past two deadlines at once, so that no round goes by unseen.
                    table.wait(
                        Math.min(pick(30_000), Math.max((table.snapshot.phaseDeadlineMs ?? 0) - table.nowMs, 0)),
                    );
            }
            table.table.seats.forEach(({ seatId, guestId }) => seatId && guestOf.set(seatId, guestId as string));
            settleLastRound();
            for (const name of guests) {
                expect(table.balanceOf(name) + table.stakeOf(name)).toBe(STARTING_CENTS + (won.get(name) as number));
            }
        }
        expect(rounds).toBeGreaterThan(50);
    });
});
