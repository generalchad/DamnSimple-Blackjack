import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CRAPS_TABLE_GAME } from "../../../DamnSimple-Blackjack/src/multiplayer/CrapsTableGame";
import { TABLE_GAMES } from "../../../DamnSimple-Blackjack/src/multiplayer/OnlineGames";
import { DEFAULT_TABLE_CONFIG } from "../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import { loadConfig } from "../../src/config";
import { RunningServer, StartOptions, startMultiplayerServer } from "../../src/index";
import { RedactedLogger } from "../../src/RedactedLogger";
import { Endpoint, ObservedSettlement } from "./LoadBot";
import { ServerMetrics, summarize } from "./LoadReport";
import { LoadTestClock } from "./LoadTestClock";

/** The games that bots can play. */
export type LoadTestGame = "blackjack" | "craps";

const BYTES_PER_MB = 1024 * 1024;
const MEMORY_SAMPLE_INTERVAL_MS = 100;
const GUEST_LIMIT_WINDOW_MS = 60_000;

/** What the load test needs from a server, whether it runs in this process or elsewhere. */
export interface ServerUnderTest {
    readonly mode: "in-process" | "target";
    readonly endpoint: Endpoint;
    /** Longest real wait for empty tables to close once everyone has left. */
    readonly emptyTablesTimeoutMs: number;
    countActiveTables(): Promise<number>;
    /** Called once play is over and only the empty-table timers are left to run. */
    startEmptyTableWait(): void;
    /** Problems only the server side can see: ledger drift, logged errors and leftover rows. */
    findFailures(settlements: readonly ObservedSettlement[]): string[];
    readMetrics(peakTables: number): ServerMetrics | null;
    stop(): Promise<void>;
}

export interface LocalServerOptions {
    /** Blackjack by default. */
    readonly game?: LoadTestGame | undefined;
    readonly origin: string;
    readonly maxTables: number;
    readonly maxGuests: number;
    /** The most players on the shared floor. By default everyone fits. */
    readonly maxFloorPlayers?: number | undefined;
    readonly speed: number;
    /** Folder for the throwaway database. Its disk decides the measured write times. */
    readonly dbDir?: string | undefined;
}

const EMPTY_TABLE_WAIT_SPEED = 30;
const LOCAL_EMPTY_TABLES_TIMEOUT_MS = 15_000;
const TARGET_EMPTY_TABLES_TIMEOUT_MS = 90_000;

interface NetRow {
    guest_id: string;
    table_id: string;
    round_id: string;
    net: number;
}

function settlementKey(guestId: string, tableId: string, roundId: string): string {
    return `${guestId}/${tableId}/${roundId}`;
}

/** Compares every balance with the ledger, and the ledger with what the players were told. */
export function findLedgerFailures(
    server: Pick<RunningServer, "database">,
    startingCents: number,
    settlements: readonly ObservedSettlement[],
): string[] {
    const { connection } = server.database;
    const failures: string[] = [];

    const drifted = connection
        .prepare(
            "SELECT g.guest_id AS guestId, g.balance_cents AS balance, " +
                "? + COALESCE(SUM(l.delta_cents), 0) AS expected " +
                "FROM guests g LEFT JOIN ledger_entries l ON l.guest_id = g.guest_id " +
                "GROUP BY g.guest_id HAVING balance <> expected",
        )
        .all(startingCents) as Array<{ guestId: string; balance: number; expected: number }>;
    for (const row of drifted) {
        failures.push(`Guest ${row.guestId} has ${row.balance} cents but the ledger adds up to ${row.expected}.`);
    }

    const nets = connection
        .prepare(
            "SELECT guest_id, table_id, round_id, SUM(delta_cents) AS net " +
                "FROM ledger_entries GROUP BY guest_id, table_id, round_id",
        )
        .all() as NetRow[];
    const netByRound = new Map(nets.map((row) => [settlementKey(row.guest_id, row.table_id, row.round_id), row.net]));
    for (const settlement of settlements) {
        const key = settlementKey(settlement.guestId, settlement.tableId, settlement.roundId);
        const ledgerNet = netByRound.get(key);
        if (ledgerNet !== settlement.netCents) {
            failures.push(`Round ${key} was shown as ${settlement.netCents} but the ledger has ${ledgerNet}.`);
        }
    }
    return failures;
}

/** Craps is not open to players yet, so in its load test it stands where the Blackjack tables are. */
const CRAPS_ON_THE_FLOOR: StartOptions["online"] = {
    games: new Map([...TABLE_GAMES, [CRAPS_TABLE_GAME.id, CRAPS_TABLE_GAME]]),
    gameAt: ({ kind }) => (kind === "blackjack" ? CRAPS_TABLE_GAME.id : null),
};

/** Starts the real service in this process on a throwaway database. */
export async function startLocalServer(options: LocalServerOptions): Promise<ServerUnderTest> {
    const directory = mkdtempSync(join(options.dbDir ?? tmpdir(), "dsb-load-"));
    const removeDirectory = (): void =>
        rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    const clock = new LoadTestClock(options.speed);
    const errorLines: string[] = [];
    const guestLimit = { limit: options.maxGuests, windowMs: GUEST_LIMIT_WINDOW_MS };

    let server: RunningServer;
    try {
        server = await startMultiplayerServer({
            config: loadConfig({
                NODE_ENV: "test",
                DB_PATH: join(directory, "load-test.sqlite"),
                ALLOWED_ORIGINS: options.origin,
                MAX_TABLES: String(options.maxTables),
                MAX_FLOOR_PLAYERS: String(options.maxFloorPlayers ?? options.maxGuests),
            }),
            logger: new RedactedLogger("error", (line) => errorLines.push(line)),
            now: clock.now,
            scheduler: clock,
            online: options.game === "craps" ? CRAPS_ON_THE_FLOOR : undefined,
            guestCreationRateLimits: { perIp: guestLimit, global: guestLimit },
            port: 0,
        });
    } catch (error) {
        removeDirectory();
        throw error;
    }

    const transactionMs: number[] = [];
    const { database } = server;
    const runTransaction = database.transaction.bind(database);
    database.transaction = <T>(fn: () => T): T => {
        const startedAt = performance.now();
        try {
            return runTransaction(fn);
        } finally {
            transactionMs.push(performance.now() - startedAt);
        }
    };

    const baselineRss = process.memoryUsage.rss();
    let peakRss = baselineRss;
    const memoryTimer = setInterval(() => {
        peakRss = Math.max(peakRss, process.memoryUsage.rss());
    }, MEMORY_SAMPLE_INTERVAL_MS);

    return {
        mode: "in-process",
        endpoint: { httpUrl: `http://127.0.0.1:${server.port}`, origin: options.origin },
        emptyTablesTimeoutMs: LOCAL_EMPTY_TABLES_TIMEOUT_MS,
        countActiveTables: () => Promise.resolve(server.registry.tables.size),
        startEmptyTableWait: () => clock.setSpeed(Math.max(options.speed, EMPTY_TABLE_WAIT_SPEED)),
        findFailures: (settlements) => {
            const failures = findLedgerFailures(server, DEFAULT_TABLE_CONFIG.startingBalanceCents, settlements);
            const { rows } = database.connection.prepare("SELECT COUNT(*) AS rows FROM tables").get() as {
                rows: number;
            };
            if (rows > 0) {
                failures.push(`${rows} closed tables are still saved in the database.`);
            }
            return [...failures, ...errorLines.map((line) => `Server logged an error: ${line}`)];
        },
        readMetrics: (peakTables) => ({
            sqliteTransactionMs: summarize(transactionMs),
            baselineRssMb: Math.round(baselineRss / BYTES_PER_MB),
            peakRssMb: Math.round(peakRss / BYTES_PER_MB),
            mbPerActiveTable:
                Math.round(((peakRss - baselineRss) / BYTES_PER_MB / Math.max(peakTables, 1)) * 100) / 100,
        }),
        stop: async () => {
            clearInterval(memoryTimer);
            try {
                await server.shutdown();
            } finally {
                removeDirectory();
            }
        },
    };
}

/** Uses a server that is already running. Its clock, database and memory are out of reach. */
export function connectToTarget(url: string, origin: string): ServerUnderTest {
    const httpUrl = url.replace(/\/+$/, "");
    return {
        mode: "target",
        endpoint: { httpUrl, origin },
        emptyTablesTimeoutMs: TARGET_EMPTY_TABLES_TIMEOUT_MS,
        countActiveTables: async () => {
            const response = await fetch(`${httpUrl}/healthz`);
            if (!response.ok) {
                throw new Error(`Health check failed with HTTP ${response.status}.`);
            }
            return ((await response.json()) as { activeTables: number }).activeTables;
        },
        startEmptyTableWait: () => undefined,
        findFailures: () => [],
        readMetrics: () => null,
        stop: () => Promise.resolve(),
    };
}
