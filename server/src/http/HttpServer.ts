import * as http from "node:http";
import { chipsToCents } from "../../../DamnSimple-Blackjack/src/core/Money";
import { CONCIERGE_BELOW_CENTS } from "../../../DamnSimple-Blackjack/src/multiplayer/ChipHelp";
import { PROTOCOL_VERSION } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { DEFAULT_TABLE_CONFIG } from "../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import type { ServerConfig } from "../config";
import type { ChipResetResult, GuestRepository, ValidatedSession } from "../db/GuestRepository";
import type { RedactedLogger } from "../RedactedLogger";
import {
    GUEST_CREATE_CATEGORY,
    GUEST_CREATE_GLOBAL_CATEGORY,
    RECOVERY_REDEEM_CATEGORY,
    RECOVERY_REDEEM_GLOBAL_CATEGORY,
    RateLimiter,
} from "./RateLimiter";
import { formatSessionCookie, parseSessionCookie } from "./SessionCookie";

const MAX_BODY_BYTES = 4096;
const SECONDS_PER_DAY = 86400;
const GLOBAL_RATE_LIMIT_KEY = "global";

type HttpMethod = "GET" | "POST";
type BodyResult = { ok: true; text: string } | { ok: false };
type JsonBodyResult = { ok: true; value: unknown } | { ok: false };

export interface HttpServerDependencies {
    readonly config: ServerConfig;
    readonly guests: GuestRepository;
    readonly logger: RedactedLogger;
    readonly getLiveStakeCents: (guestId: string) => number;
    readonly getActiveTableCount: () => number;
    readonly onChipsReset?: ((guestId: string, balanceCents: number) => void) | undefined;
    readonly onSessionsRevoked?: ((guestId: string) => void) | undefined;
    readonly rateLimiter?: RateLimiter | undefined;
    readonly trustProxy?: boolean | undefined;
    readonly now?: (() => number) | undefined;
}

function expectedMethodForPath(pathname: string): HttpMethod | null {
    switch (pathname) {
        case "/healthz":
            return "GET";
        case "/api/session":
        case "/api/recovery/generate":
        case "/api/recovery/redeem":
        case "/api/chips/reset":
        case "/api/concierge/grant":
            return "POST";
        default:
            return null;
    }
}

function readClientIp(req: http.IncomingMessage, trustProxy: boolean): string {
    if (trustProxy) {
        const header = req.headers["x-forwarded-for"];
        const rawHeader = Array.isArray(header) ? header.join(",") : header;
        if (rawHeader !== undefined) {
            const entries = rawHeader.split(",");
            // A single trusted proxy appends the real client address to the right.
            const rightmost = entries[entries.length - 1].trim();
            if (rightmost.length > 0) {
                return rightmost;
            }
        }
    }
    return req.socket.remoteAddress ?? "unknown";
}

function readRecoveryCode(value: unknown): string | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return null;
    }
    const code = (value as Record<string, unknown>).recoveryCode;
    return typeof code === "string" ? code : null;
}

function retryAfterSeconds(retryAfterMs: number): number {
    return Math.max(1, Math.ceil(retryAfterMs / 1000));
}

/** Reads and validates the session cookie, renewing the session through the repository. */
export function authenticateRequest(req: http.IncomingMessage, guests: GuestRepository): ValidatedSession | null {
    const rawToken = parseSessionCookie(req.headers.cookie);
    if (rawToken === null) {
        return null;
    }
    return guests.validateAndRenewSession(rawToken);
}

/** HTTP API server for guest sessions, recovery codes and chip resets. */
export class HttpServer {
    public readonly server: http.Server;
    private readonly config: ServerConfig;
    private readonly guests: GuestRepository;
    private readonly logger: RedactedLogger;
    private readonly getLiveStakeCents: (guestId: string) => number;
    private readonly getActiveTableCount: () => number;
    private readonly onChipsReset: ((guestId: string, balanceCents: number) => void) | undefined;
    private readonly onSessionsRevoked: ((guestId: string) => void) | undefined;
    private readonly rateLimiter: RateLimiter;
    private readonly trustProxy: boolean;
    private readonly now: () => number;

    public constructor(dependencies: HttpServerDependencies) {
        this.config = dependencies.config;
        this.guests = dependencies.guests;
        this.logger = dependencies.logger;
        this.getLiveStakeCents = dependencies.getLiveStakeCents;
        this.getActiveTableCount = dependencies.getActiveTableCount;
        this.onChipsReset = dependencies.onChipsReset;
        this.onSessionsRevoked = dependencies.onSessionsRevoked;
        this.trustProxy = dependencies.trustProxy ?? false;
        this.now = dependencies.now ?? Date.now;
        this.rateLimiter = dependencies.rateLimiter ?? new RateLimiter({ now: this.now });
        this.server = http.createServer((req, res) => {
            void this.handleRequest(req, res);
        });
    }

    /** Binds the server, defaulting to the configured address, and resolves with the bound port. */
    public listen(port?: number, host?: string): Promise<number> {
        const listenPort = port ?? this.config.port;
        const listenHost = host ?? this.config.host;
        return new Promise((resolve, reject) => {
            const onError = (error: Error) => {
                this.server.off("listening", onListening);
                reject(error);
            };
            const onListening = () => {
                this.server.off("error", onError);
                const address = this.server.address();
                if (address === null || typeof address === "string") {
                    reject(new Error("HTTP server listening address is unavailable."));
                    return;
                }
                resolve(address.port);
            };
            this.server.once("error", onError);
            this.server.once("listening", onListening);
            this.server.listen(listenPort, listenHost);
        });
    }

    /** Stops accepting connections, closes idle keep-alive sockets and resolves when closed. */
    public close(): Promise<void> {
        return new Promise((resolve, reject) => {
            if (!this.server.listening) {
                resolve();
                return;
            }
            this.server.close((error) => {
                if (error !== undefined) {
                    reject(error);
                    return;
                }
                resolve();
            });
            this.server.closeIdleConnections();
        });
    }

    private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        this.applyCommonHeaders(res);
        const rawUrl = req.url ?? "/";
        const queryIndex = rawUrl.indexOf("?");
        const route = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
        res.once("finish", () => {
            const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
            this.logger.log(level, "http request", {
                method: req.method ?? "UNKNOWN",
                route,
                status: res.statusCode,
            });
        });

        try {
            await this.dispatch(req, res, route);
        } catch {
            if (!res.headersSent && !res.destroyed) {
                this.sendJson(res, 500, { error: "INTERNAL_ERROR" });
            } else if (!res.writableEnded) {
                res.destroy();
            }
        }
    }

    private async dispatch(req: http.IncomingMessage, res: http.ServerResponse, route: string): Promise<void> {
        const expectedMethod = expectedMethodForPath(route);
        if (expectedMethod === null) {
            this.sendJson(res, 404, { error: "NOT_FOUND" });
            return;
        }
        if ((req.method ?? "") !== expectedMethod) {
            res.setHeader("Allow", expectedMethod);
            this.sendJson(res, 405, { error: "METHOD_NOT_ALLOWED" });
            return;
        }
        if (expectedMethod === "POST" && !this.isOriginAllowed(req)) {
            this.drainRequestBody(req);
            this.sendJson(res, 403, { error: "ORIGIN_NOT_ALLOWED" });
            return;
        }

        switch (route) {
            case "/healthz":
                this.handleHealthz(res);
                return;
            case "/api/session":
                await this.handleSession(req, res);
                return;
            case "/api/recovery/generate":
                await this.handleRecoveryGenerate(req, res);
                return;
            case "/api/recovery/redeem":
                await this.handleRecoveryRedeem(req, res);
                return;
            case "/api/chips/reset":
                await this.handleChipRefill(req, res, (guestId) => this.resetChips(guestId));
                return;
            case "/api/concierge/grant":
                await this.handleChipRefill(req, res, (guestId) => this.grantChips(guestId));
                return;
        }
    }

    private handleHealthz(res: http.ServerResponse): void {
        this.sendJson(res, 200, {
            status: "ok",
            protocolVersion: PROTOCOL_VERSION,
            activeTables: this.getActiveTableCount(),
        });
    }

    private async handleSession(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const body = await this.readJsonBody(req, res, true);
        if (!body.ok) {
            return;
        }
        const session = authenticateRequest(req, this.guests);
        if (session !== null) {
            if (session.renewed) {
                const rawToken = parseSessionCookie(req.headers.cookie);
                if (rawToken !== null) {
                    this.setSessionCookie(res, rawToken);
                }
            }
            this.sendJson(res, 200, this.buildSessionPayload(session.guest.guestId, session.guest.balanceCents));
            return;
        }

        const creation = this.rateLimiter.checkAll([
            { key: readClientIp(req, this.trustProxy), category: GUEST_CREATE_CATEGORY },
            { key: GLOBAL_RATE_LIMIT_KEY, category: GUEST_CREATE_GLOBAL_CATEGORY },
        ]);
        if (!creation.allowed) {
            this.sendRateLimited(res, creation.retryAfterMs);
            return;
        }

        const issued = this.guests.createGuestWithSession(DEFAULT_TABLE_CONFIG.startingBalanceCents);
        this.setSessionCookie(res, issued.rawSessionToken);
        this.sendJson(res, 200, this.buildSessionPayload(issued.guest.guestId, issued.guest.balanceCents));
    }

    private buildSessionPayload(guestId: string, balanceCents: number): Record<string, unknown> {
        return {
            guestId,
            balanceCents,
            // A page only asks for the shared floor when the service has one, since an older service would seat it.
            hasFloor: this.config.maxFloorPlayers > 0,
            // Tabs opened before balances moved to cents need this field to get as far as the
            // socket, where the version check tells the player to reload.
            balanceHalfChips: Math.floor(balanceCents / 50),
            hasRecoveryCode: this.guests.hasRecoveryCode(guestId),
            protocolVersion: PROTOCOL_VERSION,
            maxSeats: this.config.maxSeats,
        };
    }

    private async handleRecoveryGenerate(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const session = authenticateRequest(req, this.guests);
        if (session === null) {
            this.drainRequestBody(req);
            this.sendJson(res, 401, { error: "NO_SESSION" });
            return;
        }
        const body = await this.readJsonBody(req, res, true);
        if (!body.ok) {
            return;
        }
        const recoveryCode = this.guests.generateRecoveryCode(session.guest.guestId);
        this.sendJson(res, 200, { recoveryCode });
    }

    private async handleRecoveryRedeem(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const clientIp = readClientIp(req, this.trustProxy);
        const ipResult = this.rateLimiter.check(clientIp, RECOVERY_REDEEM_CATEGORY);
        if (!ipResult.allowed) {
            this.drainRequestBody(req);
            this.sendRateLimited(res, ipResult.retryAfterMs);
            return;
        }
        const globalResult = this.rateLimiter.check(GLOBAL_RATE_LIMIT_KEY, RECOVERY_REDEEM_GLOBAL_CATEGORY);
        if (!globalResult.allowed) {
            this.drainRequestBody(req);
            this.sendRateLimited(res, globalResult.retryAfterMs);
            return;
        }

        const body = await this.readJsonBody(req, res, false);
        if (!body.ok) {
            return;
        }
        const recoveryCode = readRecoveryCode(body.value);
        if (recoveryCode === null) {
            this.sendJson(res, 400, { error: "INVALID_RECOVERY_CODE" });
            return;
        }
        const redeemed = this.guests.redeemRecoveryCode(recoveryCode);
        if (redeemed === null) {
            this.sendJson(res, 400, { error: "INVALID_RECOVERY_CODE" });
            return;
        }
        this.onSessionsRevoked?.(redeemed.guest.guestId);
        this.setSessionCookie(res, redeemed.rawSessionToken);
        this.sendJson(res, 200, {
            guestId: redeemed.guest.guestId,
            balanceCents: redeemed.guest.balanceCents,
            newRecoveryCode: redeemed.newRecoveryCode,
        });
    }

    private resetChips(guestId: string): ChipResetResult {
        return this.guests.resetBrokeGuestChips(guestId, {
            minBetCents: chipsToCents(DEFAULT_TABLE_CONFIG.minBetChips),
            resetToCents: DEFAULT_TABLE_CONFIG.startingBalanceCents,
            hasActiveWager: this.getLiveStakeCents(guestId) > 0,
        });
    }

    private grantChips(guestId: string): ChipResetResult {
        return this.guests.grantConciergeChips(guestId, {
            belowCents: CONCIERGE_BELOW_CENTS,
            refillToCents: DEFAULT_TABLE_CONFIG.startingBalanceCents,
            liveStakeCents: this.getLiveStakeCents(guestId),
        });
    }

    private async handleChipRefill(
        req: http.IncomingMessage,
        res: http.ServerResponse,
        refill: (guestId: string) => ChipResetResult,
    ): Promise<void> {
        const session = authenticateRequest(req, this.guests);
        if (session === null) {
            this.drainRequestBody(req);
            this.sendJson(res, 401, { error: "NO_SESSION" });
            return;
        }
        const body = await this.readJsonBody(req, res, true);
        if (!body.ok) {
            return;
        }

        const guestId = session.guest.guestId;
        const result = refill(guestId);
        if (result.ok) {
            this.onChipsReset?.(guestId, result.balanceCents);
            this.sendJson(res, 200, { balanceCents: result.balanceCents });
            return;
        }
        switch (result.reason) {
            case "ACTIVE_WAGER":
                this.sendJson(res, 409, { error: "ACTIVE_WAGER" });
                return;
            case "NOT_BROKE":
                this.sendJson(res, 409, { error: "NOT_BROKE" });
                return;
            case "COOLDOWN": {
                const remainingMs = Math.max(0, result.cooldownEndsAtMs - this.now());
                res.setHeader("Retry-After", String(retryAfterSeconds(remainingMs)));
                this.sendJson(res, 429, {
                    error: "COOLDOWN",
                    cooldownEndsAtMs: result.cooldownEndsAtMs,
                });
                return;
            }
            case "UNKNOWN_GUEST":
                this.sendJson(res, 404, { error: "UNKNOWN_GUEST" });
                return;
        }
    }

    private sendRateLimited(res: http.ServerResponse, retryAfterMs: number): void {
        res.setHeader("Retry-After", String(retryAfterSeconds(retryAfterMs)));
        this.sendJson(res, 429, { error: "RATE_LIMITED", retryAfterMs });
    }

    private isOriginAllowed(req: http.IncomingMessage): boolean {
        if (this.config.allowedOrigins.length === 0) {
            return true;
        }
        const origin = req.headers.origin;
        return typeof origin === "string" && this.config.allowedOrigins.includes(origin);
    }

    private setSessionCookie(res: http.ServerResponse, rawToken: string): void {
        res.setHeader(
            "Set-Cookie",
            formatSessionCookie(rawToken, {
                secure: this.config.cookieSecure,
                maxAgeSeconds: this.config.sessionTtlDays * SECONDS_PER_DAY,
            }),
        );
    }

    private applyCommonHeaders(res: http.ServerResponse): void {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
    }

    private sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
        if (res.writableEnded) {
            return;
        }
        this.applyCommonHeaders(res);
        res.statusCode = statusCode;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        const payload = JSON.stringify(body);
        res.setHeader("Content-Length", Buffer.byteLength(payload, "utf8"));
        res.end(payload);
    }

    private async readJsonBody(
        req: http.IncomingMessage,
        res: http.ServerResponse,
        allowEmpty: boolean,
    ): Promise<JsonBodyResult> {
        const body = await this.readRequestBody(req);
        if (!body.ok) {
            this.sendJson(res, 413, { error: "PAYLOAD_TOO_LARGE" });
            return { ok: false };
        }
        if (body.text.trim().length === 0) {
            if (allowEmpty) {
                return { ok: true, value: undefined };
            }
            this.sendJson(res, 400, { error: "INVALID_JSON" });
            return { ok: false };
        }
        try {
            return { ok: true, value: JSON.parse(body.text) };
        } catch {
            this.sendJson(res, 400, { error: "INVALID_JSON" });
            return { ok: false };
        }
    }

    private readRequestBody(req: http.IncomingMessage): Promise<BodyResult> {
        return new Promise((resolve, reject) => {
            const chunks: Buffer[] = [];
            let totalBytes = 0;
            let settled = false;

            const detach = () => {
                req.off("data", onData);
                req.off("end", onEnd);
            };
            const fail = (error: Error) => {
                if (settled) {
                    return;
                }
                settled = true;
                detach();
                req.off("error", fail);
                reject(error);
            };
            const onData = (chunk: Buffer) => {
                if (settled) {
                    return;
                }
                totalBytes += chunk.length;
                if (totalBytes > MAX_BODY_BYTES) {
                    settled = true;
                    detach();
                    // Discard the rest without storing it so the client still receives the 413.
                    this.drainRequestBody(req);
                    resolve({ ok: false });
                    return;
                }
                chunks.push(chunk);
            };
            const onEnd = () => {
                if (settled) {
                    return;
                }
                settled = true;
                detach();
                req.off("error", fail);
                resolve({ ok: true, text: Buffer.concat(chunks, totalBytes).toString("utf8") });
            };

            req.on("data", onData);
            req.on("end", onEnd);
            req.on("error", fail);
        });
    }

    private drainRequestBody(req: http.IncomingMessage): void {
        if (!req.readableEnded && !req.destroyed) {
            req.resume();
        }
    }
}
