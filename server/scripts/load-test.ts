import { DEFAULT_MAX_SEATS } from "../src/config";
import { BlackjackBot } from "./loadtest/BlackjackBot";
import { CrapsBot } from "./loadtest/CrapsBot";
import { FloorStats, FloorWalkerBot } from "./loadtest/FloorWalkerBot";
import { BotSession, BotStats, LoadBot, createBotSession } from "./loadtest/LoadBot";
import { FloorReport, LoadTestReport, formatReport, summarize } from "./loadtest/LoadReport";
import { LoadTestGame, ServerUnderTest, connectToTarget, startLocalServer } from "./loadtest/ServerUnderTest";

const DEFAULT_ORIGIN = "http://localhost:5555";
const WAVE_SIZE = 7;
const WAVE_INTERVAL_MS = 500;
const TABLE_POLL_INTERVAL_MS = 100;
/** Generous: a round takes about ten seconds unless a turn clock has to run out. */
const STALL_TIMEOUT_PER_ROUND_MS = 60_000;
const STALL_TIMEOUT_BASE_MS = 60_000;
/** A faster clock does not make the computer faster. */
const MIN_STALL_TIMEOUT_MS = 30_000;
const FILL_TIMEOUT_MS = 30_000;

const USAGE =
    "Usage: load-test [--game blackjack|craps] [--clients 35] [--walkers 20] [--rounds 5] [--max-tables 10] [--disconnect-rate 0.15] [--speed 1] " +
    "[--db-dir <folder>] [--target <http(s) URL>] [--origin <allowed origin>]";

export interface LoadTestOptions {
    readonly game: LoadTestGame;
    readonly clients: number;
    /** Players who only walk the casino floor meanwhile. */
    readonly walkers: number;
    readonly rounds: number;
    readonly maxTables: number;
    /** Chance, from 0 to 1, that a player loses the connection during a round. */
    readonly disconnectRate: number;
    /** How fast the in-process server's clock runs. Leave at 1 for real measurements. */
    readonly speed: number;
    readonly origin: string;
    readonly dbDir?: string | undefined;
    /** Base URL of a running server. Starts one in this process when absent. */
    readonly target?: string | undefined;
}

export const DEFAULT_LOAD_TEST_OPTIONS: LoadTestOptions = Object.freeze({
    game: "blackjack",
    clients: 35,
    // With the players, this stays below the number of new guests that a server takes from one address.
    walkers: 20,
    rounds: 5,
    maxTables: 10,
    disconnectRate: 0.15,
    speed: 1,
    origin: DEFAULT_ORIGIN,
});

function parsePositiveInteger(flag: string, raw: string): number {
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 1) {
        throw new Error(`${flag} must be a positive integer, received "${raw}". ${USAGE}`);
    }
    return value;
}

function parseNumber(flag: string, raw: string, isValid: (value: number) => boolean, expected: string): number {
    const value = Number(raw);
    if (!Number.isFinite(value) || !isValid(value)) {
        throw new Error(`${flag} must be ${expected}, received "${raw}". ${USAGE}`);
    }
    return value;
}

const FLAG_PARSERS: Readonly<Record<string, (raw: string) => Partial<LoadTestOptions>>> = {
    "--game": (raw) => {
        if (raw !== "blackjack" && raw !== "craps") {
            throw new Error(`--game must be blackjack or craps, received "${raw}". ${USAGE}`);
        }
        return { game: raw };
    },
    "--clients": (raw) => ({ clients: parsePositiveInteger("--clients", raw) }),
    "--walkers": (raw) => ({
        walkers: parseNumber("--walkers", raw, (value) => Number.isInteger(value) && value >= 0, "a whole number"),
    }),
    "--rounds": (raw) => ({ rounds: parsePositiveInteger("--rounds", raw) }),
    "--max-tables": (raw) => ({ maxTables: parsePositiveInteger("--max-tables", raw) }),
    "--disconnect-rate": (raw) => ({
        disconnectRate: parseNumber("--disconnect-rate", raw, (value) => value >= 0 && value <= 1, "from 0 to 1"),
    }),
    "--speed": (raw) => ({ speed: parseNumber("--speed", raw, (value) => value > 0, "above 0") }),
    "--origin": (raw) => ({ origin: raw }),
    "--db-dir": (raw) => ({ dbDir: raw }),
    "--target": (raw) => {
        if (!/^https?:\/\//.test(raw)) {
            throw new Error(`--target must be an http or https URL, received "${raw}". ${USAGE}`);
        }
        return { target: raw };
    },
};

export function parseLoadTestArgs(argv: readonly string[]): LoadTestOptions {
    let options = DEFAULT_LOAD_TEST_OPTIONS;
    for (let index = 0; index < argv.length; index += 2) {
        const flag = argv[index];
        const parse = Object.hasOwn(FLAG_PARSERS, flag) ? FLAG_PARSERS[flag] : undefined;
        if (parse === undefined) {
            throw new Error(`Unknown argument "${flag}". ${USAGE}`);
        }
        const value = argv.at(index + 1);
        if (value === undefined || value.trim().length === 0 || value.startsWith("--")) {
            throw new Error(`Missing value for ${flag}. ${USAGE}`);
        }
        options = { ...options, ...parse(value) };
    }
    const seats = options.maxTables * DEFAULT_MAX_SEATS;
    if (options.clients > seats) {
        throw new Error(`${options.clients} clients do not fit in ${options.maxTables} tables (${seats} seats).`);
    }
    if (options.target !== undefined && (options.speed !== 1 || options.dbDir !== undefined)) {
        throw new Error("--speed and --db-dir apply only to the in-process server, not to --target.");
    }
    if (options.target !== undefined && options.game === "craps") {
        throw new Error("--game craps applies only to the in-process server, because other servers do not run it yet.");
    }
    return options;
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Runs `work`, but gives up with a description of what was still going on after `timeoutMs`. */
async function withTimeout<T>(work: Promise<T>, timeoutMs: number, describe: () => string): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(describe())), timeoutMs);
    });
    try {
        return await Promise.race([work, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

function createSessions(server: ServerUnderTest, count: number): Promise<BotSession[]> {
    return Promise.all(Array.from({ length: count }, () => createBotSession(server.endpoint)));
}

/** Seats the players in waves, has each play its rounds and leave, and waits for all of them. */
async function playRounds(bots: readonly LoadBot[], options: LoadTestOptions): Promise<void> {
    const runBot = async (bot: LoadBot, index: number): Promise<void> => {
        await delay((Math.floor(index / WAVE_SIZE) * WAVE_INTERVAL_MS) / options.speed);
        if ((await bot.join()) === "busy") {
            throw new Error(`${bot.describe()}: refused a seat although the server should have room`);
        }
        await bot.play();
        await bot.leave();
    };
    const timeoutMs = Math.max(
        MIN_STALL_TIMEOUT_MS,
        (STALL_TIMEOUT_BASE_MS + options.rounds * STALL_TIMEOUT_PER_ROUND_MS) / options.speed,
    );
    await withTimeout(
        Promise.all(bots.map(runBot)),
        timeoutMs,
        () => `Play stalled after ${timeoutMs} ms:\n${bots.map((bot) => bot.describe()).join("\n")}`,
    );
}

/** Fills every seat on the server, then checks that one more player is turned away. */
async function checkTableBusy(seated: readonly LoadBot[], extra: LoadBot): Promise<"passed" | "failed"> {
    const outcomes = await Promise.all(seated.map((bot) => bot.join()));
    const isFull = outcomes.every((outcome) => outcome === "seated");
    const wasRefused = (await extra.join()) === "busy";
    if (!wasRefused) {
        await extra.leave();
    }
    return isFull && wasRefused ? "passed" : "failed";
}

async function waitForTables(server: ServerUnderTest, atMost: number): Promise<number> {
    const deadline = performance.now() + server.emptyTablesTimeoutMs;
    let count = await server.countActiveTables();
    while (count > atMost && performance.now() < deadline) {
        await delay(TABLE_POLL_INTERVAL_MS);
        count = await server.countActiveTables();
    }
    return count;
}

/** Sends walkers out onto the shared floor, if the server has one. The returned function brings them back in. */
async function startWalkers(
    server: ServerUnderTest,
    { walkers, speed }: LoadTestOptions,
    stats: FloorStats,
): Promise<() => FloorReport | null> {
    const sessions = (await createSessions(server, walkers)).filter(({ hasFloor }) => hasFloor);
    const startedAt = performance.now();
    const { endpoint } = server;
    const bots = sessions.map(
        (session, index) => new FloorWalkerBot({ name: `walker-${index + 1}`, endpoint, session, stats, speed }),
    );
    return () => {
        const seconds = (performance.now() - startedAt) / 1000;
        bots.forEach((bot) => bot.stop());
        const { refused, updates, bytes, echoLatenciesMs } = stats;
        const strolled = bots.length - refused;
        return bots.length === 0
            ? null
            : {
                  walkers: bots.length,
                  refused,
                  updates,
                  kbPerSecondEach: Math.round((bytes / 1024 / seconds / Math.max(strolled, 1)) * 100) / 100,
                  echoLatencyMs: summarize(echoLatenciesMs),
              };
    };
}

async function measure(server: ServerUnderTest, options: LoadTestOptions): Promise<LoadTestReport> {
    // A set, because a health check that keeps failing says the same thing every time.
    const failures = new Set<string>();
    const stats = new BotStats();
    // Filling the seats is not play, so its latencies stay out of the measurement.
    const fillStats = new BotStats();
    const bots: LoadBot[] = [];
    const createBot = (session: BotSession, name: string, botStats: BotStats): LoadBot => {
        const { game, rounds, disconnectRate, speed } = options;
        const Bot = game === "craps" ? CrapsBot : BlackjackBot;
        const bot = new Bot({
            name,
            session,
            stats: botStats,
            endpoint: server.endpoint,
            rounds,
            disconnectRate,
            speed,
        });
        bots.push(bot);
        return bot;
    };

    const tablesBefore = await server.countActiveTables();
    let peakTables = tablesBefore;
    let isSampling = false;
    const tableTimer = setInterval(() => {
        if (isSampling) {
            return;
        }
        isSampling = true;
        server
            .countActiveTables()
            .then(
                (count) => {
                    peakTables = Math.max(peakTables, count);
                },
                (error: unknown) => failures.add(`Could not count tables: ${String(error)}`),
            )
            .finally(() => {
                isSampling = false;
            });
    }, TABLE_POLL_INTERVAL_MS);

    const floorStats = new FloorStats();
    let stopWalkers: (() => FloorReport | null) | null = null;
    let floor: FloorReport | null = null;
    let playSeconds = 0;
    let tableBusyCheck: LoadTestReport["tableBusyCheck"] = "skipped";
    let finalTables: number | null = null;
    try {
        const sessions = await createSessions(server, options.clients);
        stopWalkers = await startWalkers(server, options, floorStats);
        const startedAt = performance.now();
        await playRounds(
            sessions.map((session, index) => createBot(session, `bot-${index + 1}`, stats)),
            options,
        );
        playSeconds = Math.round((performance.now() - startedAt) / 100) / 10;
        floor = stopWalkers();
        stopWalkers = null;

        // Filling someone else's server would lock its real players out, so only do it to our own.
        if (server.mode === "in-process") {
            const seats = options.maxTables * DEFAULT_MAX_SEATS;
            const extraSessions = await createSessions(server, seats + 1 - sessions.length);
            const fillers = [...sessions, ...extraSessions].map((session, index) =>
                createBot(session, `filler-${index + 1}`, fillStats),
            );
            const extra = fillers[seats];
            const seated = fillers.slice(0, seats);
            tableBusyCheck = await withTimeout(
                checkTableBusy(seated, extra),
                FILL_TIMEOUT_MS,
                () => `Filling every seat took longer than ${FILL_TIMEOUT_MS} ms.`,
            );
            peakTables = Math.max(peakTables, await server.countActiveTables());
            if (tableBusyCheck === "failed") {
                failures.add(`The server did not refuse player ${seats + 1} with every seat taken.`);
            }
            await withTimeout(
                Promise.all(seated.map((bot) => bot.leave())),
                FILL_TIMEOUT_MS,
                () => `Emptying every seat took longer than ${FILL_TIMEOUT_MS} ms.`,
            );
        }

        server.startEmptyTableWait();
        finalTables = await waitForTables(server, tablesBefore);
        if (finalTables > tablesBefore) {
            failures.add(`${finalTables} tables are still open; there were ${tablesBefore} before the test.`);
        }
    } catch (error) {
        failures.add(error instanceof Error ? error.message : String(error));
        for (const bot of bots) {
            bot.abort();
        }
    } finally {
        clearInterval(tableTimer);
        floor = stopWalkers?.() ?? floor;
    }

    for (const failure of [
        ...floorStats.failures,
        ...stats.balanceMismatches,
        ...server.findFailures(stats.settlements),
    ]) {
        failures.add(failure);
    }
    return {
        ok: failures.size === 0,
        failures: [...failures],
        mode: server.mode,
        clients: options.clients,
        rounds: options.rounds,
        maxTables: options.maxTables,
        disconnectRate: options.disconnectRate,
        speed: options.speed,
        playSeconds,
        actions: Object.fromEntries(stats.actionCounts),
        actionErrors: Object.fromEntries(stats.actionErrors),
        ackLatencyMs: summarize(stats.ackLatenciesMs),
        settledRounds: stats.settlements.length,
        missedSettlements: stats.missedSettlements,
        disconnects: stats.disconnects,
        reconnects: stats.reconnects,
        wentBroke: stats.wentBroke,
        tablesOpened: new Set([...stats.tableIds, ...fillStats.tableIds]).size,
        peakTables,
        tableBusyCheck,
        finalTables,
        floor,
        server: server.readMetrics(peakTables),
    };
}

/** Plays real rounds over real sockets and reports latency, memory and any chip that went missing. */
export async function runLoadTest(options: LoadTestOptions): Promise<LoadTestReport> {
    const server =
        options.target !== undefined
            ? connectToTarget(options.target, options.origin)
            : await startLocalServer({
                  game: options.game,
                  origin: options.origin,
                  maxTables: options.maxTables,
                  maxGuests: options.maxTables * DEFAULT_MAX_SEATS + 1 + options.walkers,
                  speed: options.speed,
                  dbDir: options.dbDir,
              });
    try {
        return await measure(server, options);
    } finally {
        await server.stop();
    }
}

async function main(): Promise<void> {
    const report = await runLoadTest(parseLoadTestArgs(process.argv.slice(2)));
    console.log(formatReport(report));
    console.log(JSON.stringify(report));
    process.exitCode = report.ok ? 0 : 1;
}

if (require.main === module) {
    main().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    });
}
