import type { Browser, BrowserContext, Page, Response as PlaywrightResponse } from "@playwright/test";
import { chipsToCents } from "../../src/core/Money";
import { applyEventToSnapshot } from "../../src/multiplayer/OnlineSnapshotReducer";
import {
    ClientMessage,
    PrivatePlayerState,
    PublicCardDto,
    PublicSeatView,
    PublicTableSnapshot,
    ServerMessage,
    TableEvent,
    TablePhase,
} from "../../src/multiplayer/Protocol";
import { clickGuiControl, installGuiHooks, waitForGameLoaded } from "./BabylonGui";
import { standBefore, waitForTableSign } from "./CasinoFloor";

const DEFAULT_WAIT_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 25;
const RECENT_MESSAGE_TYPE_LIMIT = 10;
const SENSITIVE_FIELD_NAMES = new Set(["recoverycode", "newrecoverycode", "token", "cookie", "set-cookie"]);
const SENSITIVE_MARKER = "[REDACTED]";

export interface ApiRequestRecord {
    readonly url: string;
    readonly pathname: string;
    readonly method: string;
}

export interface ApiCallRecord extends ApiRequestRecord {
    readonly status: number;
    readonly body: unknown;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function parseUrl(rawUrl: string): URL | null {
    try {
        return new URL(rawUrl);
    } catch {
        return null;
    }
}

function pathnameOf(rawUrl: string): string | null {
    const url = parseUrl(rawUrl);
    return url === null ? null : url.pathname;
}

function sanitizedUrl(rawUrl: string): string {
    const url = parseUrl(rawUrl);
    return url === null ? "" : `${url.origin}${url.pathname}`;
}

function sanitizeDiagnosticText(text: string): string {
    return text
        .replace(/((?:set-)?cookie)\s*:\s*[^\r\n]+/gi, `$1: ${SENSITIVE_MARKER}`)
        .replace(/dsb_session=[^;\s]+/gi, `dsb_session=${SENSITIVE_MARKER}`);
}

function isSensitiveKey(key: string): boolean {
    return SENSITIVE_FIELD_NAMES.has(key.toLowerCase());
}

function redactSensitive(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map((item) => redactSensitive(item));
    }
    if (typeof value === "object" && value !== null) {
        const redacted: Record<string, unknown> = {};
        for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
            redacted[key] = isSensitiveKey(key) ? SENSITIVE_MARKER : redactSensitive(nested);
        }
        return redacted;
    }
    return value;
}

function framePayloadToString(payload: string | Buffer): string {
    return typeof payload === "string" ? payload : payload.toString("utf8");
}

function parseMessage<T extends { type: string }>(raw: string): T | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return null;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return null;
    }
    const type = (parsed as Record<string, unknown>).type;
    if (typeof type !== "string" || type.length === 0) {
        return null;
    }
    return parsed as T;
}

function isGameSocketUrl(rawUrl: string): boolean {
    if (rawUrl.includes("/webpack-hmr")) {
        return false;
    }
    const pathname = pathnameOf(rawUrl);
    return pathname !== null && (pathname === "/ws" || pathname.endsWith("/ws"));
}

function isSuccessfulSessionPost(call: ApiCallRecord): boolean {
    return call.pathname === "/api/session" && call.method === "POST" && call.status === 200;
}

/** Exact stake and payout of one public seat, both in cents. */
export function computeSeatStakeAndPayout(seat: PublicSeatView): {
    stakeCents: number;
    payoutCents: number;
} {
    let stakeCents = seat.insuranceCents;
    let payoutCents = seat.insurancePayoutCents ?? 0;
    for (const hand of seat.hands) {
        stakeCents += chipsToCents(hand.betChips);
        payoutCents += hand.payoutCents ?? 0;
    }
    return { stakeCents, payoutCents };
}

/**
 * One isolated browser player for the local multiplayer E2E suite. It records the
 * browser's HTTP API calls, game WebSocket traffic, derived table state and page
 * errors, and fails fast on hidden-card leaks or non-monotonic event sequences.
 */
export class PlayerSession {
    public readonly name: string;
    public readonly context: BrowserContext;
    public readonly page: Page;

    public readonly apiRequests: ApiRequestRecord[] = [];
    public readonly apiCalls: ApiCallRecord[] = [];
    public readonly wsUrls: string[] = [];
    public wsConnectCount = 0;
    public wsCloseCount = 0;
    public readonly serverMessages: ServerMessage[] = [];
    public readonly clientMessages: ClientMessage[] = [];
    public readonly tableEvents: TableEvent[] = [];

    public latestWelcome: Extract<ServerMessage, { type: "welcome" }> | null = null;
    public latestSnapshot: PublicTableSnapshot | null = null;
    public latestPhase: TablePhase | null = null;
    public latestRoundId: string | null = null;
    public latestRoundNumber: number | null = null;
    public latestActingSeatIndex: number | null = null;
    public latestActingHandId: string | null = null;
    public latestPrivateState: PrivatePlayerState | null = null;
    public readonly welcomes: Array<Extract<ServerMessage, { type: "welcome" }>> = [];
    public readonly snapshots: PublicTableSnapshot[] = [];
    public readonly privateStates: PrivatePlayerState[] = [];
    public readonly acks: Array<Extract<ServerMessage, { type: "action_ack" }>> = [];
    public readonly actionErrors: Array<Extract<ServerMessage, { type: "action_error" }>> = [];
    public readonly settledRounds: Array<Extract<TableEvent, { type: "round_settled" }>> = [];
    public sessionReplacedCount = 0;
    public readonly pageErrors: string[] = [];
    public readonly consoleErrors: string[] = [];
    public readonly cardLeakErrors: string[] = [];
    public readonly sequenceErrors: string[] = [];

    private readonly wsMessageTypes: string[] = [];
    private lastEventSeq: number | null = null;
    private closed = false;

    private constructor(name: string, context: BrowserContext, page: Page) {
        this.name = name;
        this.context = context;
        this.page = page;
        this.attachListeners();
    }

    /** Creates an isolated context and page. GUI hooks are installed before the page exists. */
    public static async create(browser: Browser, name = "player"): Promise<PlayerSession> {
        const context = await browser.newContext();
        try {
            await installGuiHooks(context);
            const page = await context.newPage();
            return new PlayerSession(name, context, page);
        } catch (error) {
            await context.close().catch(() => undefined);
            throw error;
        }
    }

    /** Opens the casino and stands the player in front of a Blackjack table. */
    public async goto(url: string, options?: { expectJoinButton?: boolean }): Promise<void> {
        try {
            const response = await this.page.goto(url, { waitUntil: "domcontentloaded" });
            if (response === null) {
                throw new Error(`GET ${sanitizedUrl(url)} returned no response.`);
            }
            if (response.status() !== 200) {
                throw new Error(`GET ${sanitizedUrl(url)} returned HTTP ${response.status()}.`);
            }
            await waitForGameLoaded(this.page);
            await standBefore(this.page);
            await waitForTableSign(this.page, options?.expectJoinButton ?? true);
        } catch (error) {
            throw new Error(
                `Player ${this.name}: goto(${sanitizedUrl(url)}) failed: ${errorText(error)}\n${this.describeState()}`,
            );
        }
    }

    /** Sits down at an open table, from the sign in front of it. */
    public joinOnline(timeoutMs = DEFAULT_WAIT_TIMEOUT_MS): Promise<void> {
        return this.arriveOnline(
            "click floorJoinOnlineButton",
            () => clickGuiControl(this.page, "floorJoinOnlineButton", { timeoutMs }),
            timeoutMs,
        );
    }

    /** Reloads the page, which must take a player with an online seat straight back to it. */
    public reloadIntoSeat(timeoutMs = DEFAULT_WAIT_TIMEOUT_MS): Promise<void> {
        return this.arriveOnline("reload", () => this.page.reload({ waitUntil: "domcontentloaded" }), timeoutMs);
    }

    /** Does something that opens an online table, and waits until the server has sent all it needs. */
    private async arriveOnline(what: string, act: () => Promise<unknown>, timeoutMs: number): Promise<void> {
        const deadline = Date.now() + timeoutMs;
        const sessionPostsBefore = this.apiCalls.filter(isSuccessfulSessionPost).length;
        const wsConnectsBefore = this.wsConnectCount;
        const welcomesBefore = this.welcomes.length;
        const snapshotsBefore = this.snapshots.length;
        const privateStatesBefore = this.privateStates.length;

        try {
            await act();
        } catch (error) {
            throw new Error(`Player ${this.name}: could not ${what}: ${errorText(error)}\n${this.describeState()}`);
        }

        await this.waitUntil(
            () => this.apiCalls.filter(isSuccessfulSessionPost).length > sessionPostsBefore,
            "POST /api/session HTTP 200",
            remainingMs(deadline),
        );
        await this.waitForWsConnect(wsConnectsBefore + 1, remainingMs(deadline));
        await this.waitForWelcome(welcomesBefore + 1, remainingMs(deadline));
        await this.waitUntil(
            () => this.snapshots.length > snapshotsBefore,
            "snapshot after join",
            remainingMs(deadline),
        );
        await this.waitUntil(
            () => this.privateStates.length > privateStatesBefore,
            "private_state after join",
            remainingMs(deadline),
        );
    }

    public waitForWelcome(
        minCount = 1,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    ): Promise<Extract<ServerMessage, { type: "welcome" }>> {
        const targetCount = Math.max(1, Math.floor(minCount));
        return this.waitUntil(
            () => (this.welcomes.length >= targetCount ? this.welcomes[targetCount - 1] : null),
            `welcome #${targetCount}`,
            timeoutMs,
        );
    }

    public waitForSnapshot(
        predicate: (snapshot: PublicTableSnapshot) => boolean,
        description: string,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    ): Promise<PublicTableSnapshot> {
        return this.waitUntil(
            () => {
                const snapshot = this.latestSnapshot;
                return snapshot !== null && predicate(snapshot) ? snapshot : null;
            },
            `snapshot (${description})`,
            timeoutMs,
        );
    }

    public waitForPhase(phase: TablePhase, timeoutMs = DEFAULT_WAIT_TIMEOUT_MS): Promise<PublicTableSnapshot> {
        return this.waitUntil(
            () => {
                const snapshot = this.latestSnapshot;
                return this.latestPhase === phase && snapshot !== null ? snapshot : null;
            },
            `phase ${phase}`,
            timeoutMs,
        );
    }

    public waitForPrivateState(
        predicate: (state: PrivatePlayerState) => boolean,
        description: string,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    ): Promise<PrivatePlayerState> {
        return this.waitUntil(
            () => {
                const state = this.latestPrivateState;
                return state !== null && predicate(state) ? state : null;
            },
            `private_state (${description})`,
            timeoutMs,
        );
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- T names the awaited event type for callers.
    public waitForEvent<T extends TableEvent["type"]>(
        predicate: (event: TableEvent) => boolean,
        description: string,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    ): Promise<TableEvent> {
        return this.waitUntil(
            () => this.tableEvents.find((event) => predicate(event)) ?? null,
            `event (${description})`,
            timeoutMs,
        );
    }

    public waitForAck(
        afterIndex: number,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    ): Promise<Extract<ServerMessage, { type: "action_ack" }>> {
        const targetIndex = Math.floor(afterIndex) + 1;
        return this.waitUntil(
            () => (this.acks.length > targetIndex ? this.acks[targetIndex] : null),
            `action_ack after index ${afterIndex}`,
            timeoutMs,
        );
    }

    public waitForRoundSettled(
        roundId?: string,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    ): Promise<Extract<TableEvent, { type: "round_settled" }>> {
        return this.waitUntil(
            () => {
                for (let index = this.settledRounds.length - 1; index >= 0; index -= 1) {
                    const event = this.settledRounds[index];
                    if (roundId === undefined || event.roundId === roundId) {
                        return event;
                    }
                }
                return null;
            },
            roundId === undefined ? "round_settled" : `round_settled ${roundId}`,
            timeoutMs,
        );
    }

    public async waitForSessionReplaced(timeoutMs = DEFAULT_WAIT_TIMEOUT_MS): Promise<void> {
        await this.waitUntil(() => (this.sessionReplacedCount > 0 ? true : null), "session_replaced", timeoutMs);
    }

    public async dropGameSocket(): Promise<void> {
        try {
            await this.page.evaluate(() => {
                const holder = window as Window & { __e2eGameSocket?: WebSocket };
                const socket = holder.__e2eGameSocket;
                if (socket === undefined) {
                    throw new Error("window.__e2eGameSocket is not set.");
                }
                socket.close(1000, "e2e_drop");
            });
        } catch (error) {
            throw new Error(
                `Player ${this.name}: could not drop game socket: ${errorText(error)}\n${this.describeState()}`,
            );
        }
    }

    public async close(): Promise<void> {
        if (this.closed) {
            return;
        }
        this.closed = true;
        try {
            await this.context.close();
        } catch {
            // A browser or context that already disappeared is safe to close.
        }
    }

    public describeState(): string {
        const state = this.latestPrivateState;
        const seatId = state === null ? "none" : state.seatId;
        const balance = state === null ? "none" : String(state.balanceCents);
        const legalActions = state === null ? "none" : JSON.stringify(state.legalActions);
        const recentWs = this.wsMessageTypes.length === 0 ? "none" : this.wsMessageTypes.join(",");
        const pageErrors = this.pageErrors.length === 0 ? "none" : this.pageErrors.join(" | ");
        return [
            `player=${this.name}`,
            `phase=${this.latestPhase ?? "none"}`,
            `roundId=${this.latestRoundId ?? "none"}`,
            `roundNumber=${this.latestRoundNumber !== null ? String(this.latestRoundNumber) : "none"}`,
            `seatId=${seatId}`,
            `actingSeatIndex=${this.latestActingSeatIndex !== null ? String(this.latestActingSeatIndex) : "none"}`,
            `balanceCents=${balance}`,
            `legalActions=${legalActions}`,
            `recentWs=${recentWs}`,
            `pageErrors=${pageErrors}`,
        ].join(" ");
    }

    public assertNoHiddenCardLeaks(): void {
        if (this.cardLeakErrors.length > 0) {
            throw new Error(
                `Player ${this.name} saw ${this.cardLeakErrors.length} hidden-card leak(s): ${this.cardLeakErrors.join("; ")}\n${this.describeState()}`,
            );
        }
    }

    public assertNoSequenceErrors(): void {
        if (this.sequenceErrors.length > 0) {
            throw new Error(
                `Player ${this.name} saw ${this.sequenceErrors.length} sequence error(s): ${this.sequenceErrors.join("; ")}\n${this.describeState()}`,
            );
        }
    }

    public assertNoPageErrors(): void {
        if (this.pageErrors.length > 0) {
            throw new Error(
                `Player ${this.name} had ${this.pageErrors.length} page error(s): ${this.pageErrors.join(" | ")}\n${this.describeState()}`,
            );
        }
    }

    private attachListeners(): void {
        this.page.on("request", (request) => {
            const pathname = pathnameOf(request.url());
            if (pathname === null || !pathname.startsWith("/api/")) {
                return;
            }
            this.apiRequests.push({
                url: sanitizedUrl(request.url()),
                pathname,
                method: request.method(),
            });
        });
        this.page.on("response", (response) => {
            void this.recordApiResponse(response);
        });
        this.page.on("websocket", (socket) => {
            this.attachWebSocket(socket);
        });
        this.page.on("pageerror", (error) => {
            this.pageErrors.push(sanitizeDiagnosticText(error instanceof Error ? error.message : String(error)));
        });
        this.page.on("console", (message) => {
            if (message.type() === "error") {
                this.consoleErrors.push(sanitizeDiagnosticText(message.text()));
            }
        });
    }

    private async recordApiResponse(response: PlaywrightResponse): Promise<void> {
        const pathname = pathnameOf(response.url());
        if (pathname === null || !pathname.startsWith("/api/")) {
            return;
        }
        let body: unknown = null;
        try {
            body = redactSensitive((await response.json()) as unknown);
        } catch {
            body = null;
        }
        this.apiCalls.push({
            url: sanitizedUrl(response.url()),
            pathname,
            method: response.request().method(),
            status: response.status(),
            body,
        });
    }

    private attachWebSocket(socket: {
        url(): string;
        on(event: "framereceived", listener: (data: { payload: string | Buffer }) => void): unknown;
        on(event: "framesent", listener: (data: { payload: string | Buffer }) => void): unknown;
        on(event: "close", listener: () => void): unknown;
    }): void {
        const url = socket.url();
        if (!isGameSocketUrl(url)) {
            return;
        }
        this.wsUrls.push(url);
        this.wsConnectCount += 1;
        socket.on("framereceived", (data) => {
            const message = parseMessage<ServerMessage>(framePayloadToString(data.payload));
            if (message !== null) {
                this.handleServerMessage(message);
            }
        });
        socket.on("framesent", (data) => {
            const message = parseMessage<ClientMessage>(framePayloadToString(data.payload));
            if (message !== null) {
                this.clientMessages.push(message);
                this.recordMessageType(`client:${message.type}`);
            }
        });
        socket.on("close", () => {
            this.wsCloseCount += 1;
        });
    }

    private handleServerMessage(message: ServerMessage): void {
        this.serverMessages.push(message);
        this.recordMessageType(message.type);
        switch (message.type) {
            case "welcome":
                this.latestWelcome = message;
                this.welcomes.push(message);
                break;
            case "snapshot": {
                const snapshot = message.snapshot;
                this.latestSnapshot = snapshot;
                this.snapshots.push(snapshot);
                this.latestPhase = snapshot.phase;
                this.latestRoundId = snapshot.roundId;
                this.latestRoundNumber = snapshot.roundNumber;
                this.latestActingSeatIndex = snapshot.actingSeatIndex;
                this.latestActingHandId = snapshot.actingHandId;
                this.lastEventSeq = snapshot.seq;
                this.scanSnapshotCards(snapshot);
                break;
            }
            case "private_state":
                this.latestPrivateState = message.state;
                this.privateStates.push(message.state);
                break;
            case "event":
                this.handleTableEvent(message.event);
                break;
            case "action_ack":
                this.acks.push(message);
                break;
            case "action_error":
                this.actionErrors.push(message);
                break;
            case "session_replaced":
                this.sessionReplacedCount += 1;
                break;
            default:
                break;
        }
    }

    private handleTableEvent(event: TableEvent): void {
        this.tableEvents.push(event);
        if (this.lastEventSeq !== null && event.seq <= this.lastEventSeq) {
            this.sequenceErrors.push(
                `event ${event.type} seq ${event.seq} did not increase after ${this.lastEventSeq}`,
            );
        }
        this.lastEventSeq = event.seq;
        this.scanEventCards(event);
        if (this.latestSnapshot === null) {
            if (event.type === "phase_changed") {
                this.latestPhase = event.phase;
                this.latestRoundId = event.roundId;
                this.latestRoundNumber = event.roundNumber;
                this.latestActingSeatIndex = event.actingSeatIndex;
                this.latestActingHandId = event.actingHandId;
            } else if (event.type === "round_settled") {
                this.latestRoundId = event.roundId;
                this.latestRoundNumber = event.roundNumber;
            }
        } else {
            const snapshot = applyEventToSnapshot(this.latestSnapshot, event);
            this.latestSnapshot = snapshot;
            this.latestPhase = snapshot.phase;
            this.latestRoundId = snapshot.roundId;
            this.latestRoundNumber = snapshot.roundNumber;
            this.latestActingSeatIndex = snapshot.actingSeatIndex;
            this.latestActingHandId = snapshot.actingHandId;
        }
        if (event.type === "round_settled") {
            this.settledRounds.push(event);
        }
    }

    private scanSnapshotCards(snapshot: PublicTableSnapshot): void {
        this.scanCards(snapshot.dealer.cards, "snapshot.dealer");
        for (const seat of snapshot.seats) {
            for (const hand of seat.hands) {
                this.scanCards(hand.cards, `snapshot.seat[${seat.seatId}].hand[${hand.handId}]`);
            }
        }
    }

    private scanEventCards(event: TableEvent): void {
        switch (event.type) {
            case "card_dealt":
                this.scanCards([event.card], "card_dealt");
                break;
            case "dealer_hole_revealed":
                this.scanCards([event.card], "dealer_hole_revealed");
                break;
            case "hand_split":
                this.scanCards([event.movedCard], "hand_split");
                break;
            case "hand_updated":
                this.scanCards(event.hand.cards, `hand_updated[${event.hand.handId}]`);
                break;
            case "seat_updated":
                for (const hand of event.seat.hands) {
                    this.scanCards(hand.cards, `seat_updated[${event.seat.seatId}].hand[${hand.handId}]`);
                }
                break;
            case "round_settled":
                this.scanCards(event.dealer.cards, "round_settled.dealer");
                for (const seat of event.seats) {
                    for (const hand of seat.hands) {
                        this.scanCards(hand.cards, `round_settled[${seat.seatId}].hand[${hand.handId}]`);
                    }
                }
                break;
            default:
                break;
        }
    }

    private scanCards(cards: readonly PublicCardDto[], context: string): void {
        for (const card of cards) {
            if (card.kind !== "hidden") {
                continue;
            }
            const raw = card as unknown as Record<string, unknown>;
            if ("suit" in raw) {
                this.cardLeakErrors.push(`${context}: hidden card exposes suit`);
            }
            if ("rank" in raw) {
                this.cardLeakErrors.push(`${context}: hidden card exposes rank`);
            }
            if (typeof card.id !== "string" || card.id.length === 0) {
                this.cardLeakErrors.push(`${context}: hidden card id must be a non-empty string`);
            }
        }
    }

    private recordMessageType(type: string): void {
        this.wsMessageTypes.push(type);
        if (this.wsMessageTypes.length > RECENT_MESSAGE_TYPE_LIMIT) {
            this.wsMessageTypes.splice(0, this.wsMessageTypes.length - RECENT_MESSAGE_TYPE_LIMIT);
        }
    }

    private async waitForWsConnect(minCount: number, timeoutMs: number): Promise<void> {
        await this.waitUntil(
            () => this.wsConnectCount >= minCount,
            `game /ws WebSocket connection #${minCount}`,
            timeoutMs,
        );
    }

    private async waitUntil<T>(
        check: () => T | null | false | undefined,
        label: string,
        timeoutMs: number,
    ): Promise<T> {
        const deadline = Date.now() + Math.max(1, timeoutMs);
        for (;;) {
            const value = check();
            if (value !== null && value !== undefined && value !== false) {
                return value;
            }
            if (Date.now() >= deadline) {
                throw new Error(
                    `Player ${this.name}: timed out after ${timeoutMs} ms waiting for ${label}.\n${this.describeState()}`,
                );
            }
            await sleep(POLL_INTERVAL_MS);
        }
    }
}

function remainingMs(deadline: number): number {
    return Math.max(1, deadline - Date.now());
}
