import { randomInt } from "node:crypto";
import { ServerShoe } from "../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { SeatRegistry } from "../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import type { TableGames } from "../../DamnSimple-Blackjack/src/multiplayer/TableGame";
import { ServerConfig, loadConfig } from "./config";
import { GameDatabase } from "./db/Database";
import { GuestRepository } from "./db/GuestRepository";
import { TablePersistence } from "./db/TablePersistence";
import { HttpServer } from "./http/HttpServer";
import {
    DEFAULT_RATE_LIMIT_RULES,
    GUEST_CREATE_CATEGORY,
    GUEST_CREATE_GLOBAL_CATEGORY,
    RateLimiter,
    RateLimitRule,
} from "./http/RateLimiter";
import { RedactedLogger } from "./RedactedLogger";
import type { GameAt } from "./ws/FloorLobby";
import { TimerScheduler } from "./ws/TableActor";
import { WsServer } from "./ws/WsServer";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
export const CLEANUP_INTERVAL_MS = MS_PER_HOUR;
export const PROCESSED_REQUEST_RETENTION_MS = MS_PER_DAY;

export interface StartOptions {
    readonly config: ServerConfig;
    readonly logger?: RedactedLogger | undefined;
    readonly now?: (() => number) | undefined;
    /** Builds each new table's shoe. Tests pass a fixed one; the default shuffles with `node:crypto`. */
    readonly createShoe?: (() => ServerShoe) | undefined;
    readonly scheduler?: TimerScheduler | undefined;
    /** Games to run besides the listed ones, and where they stand. A test uses it before a game opens to players. */
    readonly online?: { readonly games: TableGames; readonly gameAt: GameAt } | undefined;
    readonly heartbeatIntervalMs?: number | undefined;
    readonly cleanupIntervalMs?: number | undefined;
    readonly guestCreationRateLimits?: { readonly perIp: RateLimitRule; readonly global: RateLimitRule } | undefined;
    readonly messageRateLimit?: { limit: number; windowMs: number } | undefined;
    /** Port to bind instead of `config.port`; 0 picks a free one. */
    readonly port?: number | undefined;
    /** Overrides `config.trustProxy`. */
    readonly trustProxy?: boolean | undefined;
}

export interface RunningServer {
    readonly port: number;
    readonly database: GameDatabase;
    readonly guests: GuestRepository;
    readonly registry: SeatRegistry;
    readonly httpServer: HttpServer;
    readonly wsServer: WsServer;
    shutdown(): Promise<void>;
}

/**
 * Opens the database, restores saved tables with a reconnect window, and only then starts
 * listening, so no join is accepted before the last committed state is back.
 */
export async function startMultiplayerServer(options: StartOptions): Promise<RunningServer> {
    const { config } = options;
    const logger = options.logger ?? new RedactedLogger(config.logLevel);
    const now = options.now ?? Date.now;
    const randomIntFn = (maxExclusive: number): number => randomInt(maxExclusive);

    const limits = options.guestCreationRateLimits;
    const rateLimiter = new RateLimiter({
        now,
        rules: limits && {
            ...DEFAULT_RATE_LIMIT_RULES,
            [GUEST_CREATE_CATEGORY]: limits.perIp,
            [GUEST_CREATE_GLOBAL_CATEGORY]: limits.global,
        },
    });

    const database = GameDatabase.open(config.dbPath);
    const guests = new GuestRepository(database, { sessionTtlMs: config.sessionTtlDays * MS_PER_DAY, now });
    const persistence = new TablePersistence(database, options.online?.games);
    const registry = new SeatRegistry({
        maxTables: config.maxTables,
        tableConfig: { maxSeats: config.maxSeats },
        games: options.online?.games,
        randomInt: randomIntFn,
        createShoe: options.createShoe ?? (() => new ServerShoe({ randomInt: randomIntFn })),
        highestKnownTableNumber: persistence.getHighestKnownTableNumber(),
    });

    let wsServer: WsServer | null = null;
    const httpServer = new HttpServer({
        config,
        guests,
        logger,
        now,
        rateLimiter,
        trustProxy: options.trustProxy ?? config.trustProxy,
        getLiveStakeCents: (guestId) => registry.getLiveStakeCents(guestId),
        getActiveTableCount: () => registry.tables.size,
        onChipsReset: (guestId) => wsServer?.notifyBalanceChanged(guestId),
        onSessionsRevoked: (guestId) => wsServer?.revokeGuestSessions(guestId),
    });
    wsServer = new WsServer({
        httpServer: httpServer.server,
        config,
        guests,
        persistence,
        registry,
        logger,
        now,
        scheduler: options.scheduler,
        randomInt: randomIntFn,
        heartbeatIntervalMs: options.heartbeatIntervalMs,
        messageRateLimit: options.messageRateLimit,
        gameAt: options.online?.gameAt,
    });

    const restored = persistence.loadAllTables(randomIntFn);
    for (const table of restored) {
        registry.gameOf(table).prepareForReconnect(table, now());
        registry.restoreTable(table);
    }
    wsServer.restoreTables(restored);
    logger.info("Restored saved tables", { tables: restored.length });

    const port = await httpServer.listen(options.port ?? config.port, config.host);
    logger.info("Multiplayer service listening", { port, host: config.host });

    const cleanupTimer = setInterval(() => {
        const nowMs = now();
        const prunedRequests = persistence.pruneOldProcessedRequests(nowMs - PROCESSED_REQUEST_RETENTION_MS);
        const prunedSessions = guests.pruneExpiredSessions(nowMs);
        const prunedBuckets = rateLimiter.pruneExpired(nowMs);
        if (prunedRequests > 0 || prunedSessions > 0 || prunedBuckets > 0) {
            logger.debug("Pruned expired server state", { prunedRequests, prunedSessions, prunedBuckets });
        }
    }, options.cleanupIntervalMs ?? CLEANUP_INTERVAL_MS);
    cleanupTimer.unref();

    let isShutDown = false;
    return {
        port,
        database,
        guests,
        registry,
        httpServer,
        wsServer,
        shutdown: async () => {
            if (isShutDown) {
                return;
            }
            isShutDown = true;
            clearInterval(cleanupTimer);
            // Upgraded sockets keep the HTTP server open, so they are closed first.
            await wsServer?.close();
            await httpServer.close();
            database.close();
            logger.info("Multiplayer service stopped");
        },
    };
}

async function main(): Promise<void> {
    const config = loadConfig();
    const logger = new RedactedLogger(config.logLevel);
    const server = await startMultiplayerServer({ config, logger });

    const stop = (signal: string): void => {
        logger.info("Shutting down", { signal });
        server.shutdown().then(
            () => process.exit(0),
            (error: unknown) => {
                logger.error("Shutdown failed", { error: String(error) });
                process.exit(1);
            },
        );
    };
    process.once("SIGINT", () => stop("SIGINT"));
    process.once("SIGTERM", () => stop("SIGTERM"));
}

if (require.main === module) {
    main().catch((error: unknown) => {
        new RedactedLogger("error").error("Multiplayer service failed to start", { error: String(error) });
        process.exit(1);
    });
}
