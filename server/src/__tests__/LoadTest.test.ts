import { DEFAULT_LOAD_TEST_OPTIONS, LoadTestOptions, parseLoadTestArgs, runLoadTest } from "../../scripts/load-test";
import { formatReport, summarize } from "../../scripts/loadtest/LoadReport";
import { LoadTestClock } from "../../scripts/loadtest/LoadTestClock";
import { findLedgerFailures, startLocalServer } from "../../scripts/loadtest/ServerUnderTest";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../db/Database";
import { GuestRepository } from "../db/GuestRepository";

const RUN_TIMEOUT_MS = 60_000;
const STARTING_CENTS = 100_000;

describe("parseLoadTestArgs", () => {
    it("uses the defaults and applies each flag", () => {
        expect(parseLoadTestArgs([])).toEqual(DEFAULT_LOAD_TEST_OPTIONS);
        expect(
            parseLoadTestArgs(["--clients", "40", "--rounds", "2", "--max-tables", "6", "--disconnect-rate", "0"]),
        ).toMatchObject({ clients: 40, rounds: 2, maxTables: 6, disconnectRate: 0 });
        expect(parseLoadTestArgs(["--game", "craps"])).toMatchObject({ game: "craps" });
        expect(parseLoadTestArgs(["--walkers", "0"])).toMatchObject({ walkers: 0 });
        expect(parseLoadTestArgs(["--target", "https://example.test", "--origin", "https://page.test"])).toMatchObject({
            target: "https://example.test",
            origin: "https://page.test",
        });
    });

    it.each([
        [["--unknown", "1"], "Unknown argument"],
        [["--toString", "1"], "Unknown argument"],
        [["--clients"], "Missing value"],
        [["--clients", "--rounds"], "Missing value"],
        [["--clients", "0"], "positive integer"],
        [["--rounds", "1.5"], "positive integer"],
        [["--disconnect-rate", "1.1"], "from 0 to 1"],
        [["--walkers", "-1"], "whole number"],
        [["--game", "poker"], "blackjack or craps"],
        [["--game", "craps", "--target", "https://example.test"], "do not run it yet"],
        [["--speed", "0"], "above 0"],
        [["--target", "ftp://example.test"], "http or https"],
        [["--clients", "8", "--max-tables", "1"], "do not fit"],
        [["--target", "http://example.test", "--speed", "2"], "only to the in-process server"],
    ])("rejects %j", (argv, message) => {
        expect(() => parseLoadTestArgs(argv)).toThrow(message);
    });
});

describe("summarize", () => {
    it("reports nearest-rank percentiles in any input order", () => {
        const samples = Array.from({ length: 200 }, (_, index) => 200 - index);
        expect(summarize(samples)).toEqual({ count: 200, p50: 100, p95: 190, p99: 198, max: 200 });
        expect(summarize([7])).toEqual({ count: 1, p50: 7, p95: 7, p99: 7, max: 7 });
        expect(summarize([])).toEqual({ count: 0, p50: 0, p95: 0, p99: 0, max: 0 });
    });
});

describe("LoadTestClock", () => {
    it("re-arms waiting timers when the pace changes and never fires a cleared one", async () => {
        const clock = new LoadTestClock();
        const cleared = jest.fn();
        const startedAt = performance.now();
        const startMs = clock.now();
        const fired = new Promise<void>((resolve) => clock.set(resolve, 60_000));
        clock.clear(clock.set(cleared, 1_000));

        clock.setSpeed(1_000);
        await fired;

        expect(clock.now() - startMs).toBeGreaterThanOrEqual(60_000);
        expect(performance.now() - startedAt).toBeLessThan(5_000);
        expect(cleared).not.toHaveBeenCalled();
    });

    it("waits again when the real timer fires a moment early", () => {
        let realMs = 0;
        jest.useFakeTimers({ doNotFake: ["performance"] });
        const realNow = jest.spyOn(performance, "now").mockImplementation(() => realMs);
        try {
            const clock = new LoadTestClock(1_000);
            const fired = jest.fn();
            clock.set(fired, 60_000);

            realMs = 59.4;
            jest.advanceTimersByTime(60);
            expect(fired).not.toHaveBeenCalled();

            realMs = 60.4;
            jest.advanceTimersByTime(1);
            expect(fired).toHaveBeenCalledTimes(1);
        } finally {
            realNow.mockRestore();
            jest.useRealTimers();
        }
    });
});

describe("findLedgerFailures", () => {
    let database: GameDatabase;
    let guests: GuestRepository;
    let guestId: string;

    beforeEach(() => {
        database = GameDatabase.open(IN_MEMORY_DB_PATH);
        guests = new GuestRepository(database, { sessionTtlMs: 60_000 });
        guestId = guests.createGuestWithSession(STARTING_CENTS).guest.guestId;
        const insert = database.connection.prepare(
            "INSERT INTO ledger_entries (entry_id, guest_id, table_id, round_id, hand_id, kind, delta_cents, " +
                "created_at) VALUES (?, ?, 'table-1', 'r-1', NULL, ?, ?, 0)",
        );
        insert.run("bet", guestId, "bet", -1000);
        insert.run("payout", guestId, "hand_payout", 2000);
    });

    afterEach(() => database.close());

    const setBalance = (cents: number): void => {
        database.connection.prepare("UPDATE guests SET balance_cents = ?").run(cents);
    };
    const settlement = (netCents: number) => ({ guestId, tableId: "table-1", roundId: "r-1", netCents });

    it("accepts a balance and settlements that match the ledger", () => {
        setBalance(STARTING_CENTS + 1000);
        expect(findLedgerFailures({ database }, STARTING_CENTS, [settlement(1000)])).toEqual([]);
    });

    it("accepts a balance the guest reset after losing their chips", () => {
        database.connection
            .prepare("UPDATE ledger_entries SET delta_cents = ? WHERE entry_id = 'payout'")
            .run(1500 - STARTING_CENTS);
        setBalance(500);
        expect(findLedgerFailures({ database }, STARTING_CENTS, [])).toEqual([]);

        const reset = { minBetCents: 1000, resetToCents: STARTING_CENTS, hasActiveWager: false };
        expect(guests.resetBrokeGuestChips(guestId, reset).ok).toBe(true);
        expect(findLedgerFailures({ database }, STARTING_CENTS, [])).toEqual([]);
    });

    it("reports a balance that drifted from the ledger", () => {
        setBalance(STARTING_CENTS + 1001);
        const failures = findLedgerFailures({ database }, STARTING_CENTS, []);
        expect(failures).toEqual([expect.stringContaining("the ledger adds up to 101000")]);
    });

    it("reports a round the ledger records differently or not at all", () => {
        setBalance(STARTING_CENTS + 1000);
        const unknownRound = { ...settlement(1000), roundId: "r-2" };
        const failures = findLedgerFailures({ database }, STARTING_CENTS, [settlement(500), unknownRound]);
        expect(failures).toEqual([
            expect.stringContaining("shown as 500 but the ledger has 1000"),
            expect.stringContaining("shown as 1000 but the ledger has undefined"),
        ]);
    });
});

describe("runLoadTest", () => {
    const options: LoadTestOptions = {
        ...DEFAULT_LOAD_TEST_OPTIONS,
        clients: 8,
        walkers: 4,
        rounds: 2,
        maxTables: 2,
        disconnectRate: 1,
        speed: 10,
    };

    it(
        "plays, drops, reconnects and leaves without losing a chip, a seat or a table",
        async () => {
            const report = await runLoadTest(options);

            expect(report.failures).toEqual([]);
            expect(report).toMatchObject({
                ok: true,
                mode: "in-process",
                tableBusyCheck: "passed",
                peakTables: 2,
                finalTables: 0,
            });
            expect(report.settledRounds + report.missedSettlements).toBe(options.clients * options.rounds);
            expect(report.disconnects).toBeGreaterThan(0);
            expect(report.reconnects).toBe(report.disconnects);
            expect(report.floor).toMatchObject({ walkers: 4, refused: 0 });
            expect(report.floor?.echoLatencyMs.count).toBeGreaterThan(0);
            expect(report.server?.sqliteTransactionMs.count).toBeGreaterThan(0);
            expect(formatReport(report)).toContain("PASS");
        },
        RUN_TIMEOUT_MS,
    );

    it(
        "plays Craps with bets that stay from roll to roll, dropped shooters and players who leave them behind",
        async () => {
            const report = await runLoadTest({ ...options, game: "craps", rounds: 8, speed: 40 });

            expect(report.failures).toEqual([]);
            expect(report).toMatchObject({ ok: true, tableBusyCheck: "passed", peakTables: 2, finalTables: 0 });
            expect(report.settledRounds).toBeGreaterThan(0);
            expect(report.actions.throw_dice).toBeGreaterThan(0);
            expect(report.disconnects).toBeGreaterThan(0);
            expect(report.reconnects).toBe(report.disconnects);
        },
        RUN_TIMEOUT_MS,
    );

    it(
        "measures a running server from outside without filling it up",
        async () => {
            const { origin } = options;
            const target = await startLocalServer({
                origin,
                maxTables: 1,
                maxGuests: 4,
                maxFloorPlayers: 1,
                speed: 20,
            });
            try {
                const report = await runLoadTest({
                    ...DEFAULT_LOAD_TEST_OPTIONS,
                    clients: 2,
                    walkers: 2,
                    rounds: 1,
                    disconnectRate: 0,
                    target: target.endpoint.httpUrl,
                });
                expect(report.failures).toEqual([]);
                expect(report).toMatchObject({
                    mode: "target",
                    tableBusyCheck: "skipped",
                    finalTables: 0,
                    server: null,
                });
            } finally {
                await target.stop();
            }
        },
        RUN_TIMEOUT_MS,
    );

    it(
        "fails with the reason when the server cannot be used",
        async () => {
            const target = await startLocalServer({ origin: options.origin, maxTables: 1, maxGuests: 1, speed: 20 });
            try {
                const report = await runLoadTest({
                    ...DEFAULT_LOAD_TEST_OPTIONS,
                    clients: 2,
                    target: target.endpoint.httpUrl,
                });
                expect(report).toMatchObject({ ok: false, finalTables: null });
                expect(report.failures).toEqual([expect.stringContaining("HTTP 429")]);
                expect(formatReport(report)).toContain("FAIL");
            } finally {
                await target.stop();
            }
        },
        RUN_TIMEOUT_MS,
    );
});
