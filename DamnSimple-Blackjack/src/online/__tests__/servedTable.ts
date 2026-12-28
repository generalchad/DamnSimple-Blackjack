import type { RuleSet } from "../../core/RuleOptions";
import type { ChipBets, SharedBetState } from "../../core/SharedBets";
import type { SharedBetListener } from "../../games/SharedBetSession";
import { PROTOCOL_VERSION, SharedBetViews, TableServerMessage } from "../../multiplayer/Protocol";
import { SimulatedTable } from "../../multiplayer/__tests__/simulatedTable";
import type { TableAction } from "../../multiplayer/TableGame";
import { OnlineClient } from "../OnlineClient";
import type { OnlineSharedBetSession } from "../OnlineSharedBetSession";
import { FakeSocket, FakeTimers, flushAsync, jsonResponse } from "./onlineFakes";

type Message = TableServerMessage<SharedBetViews>;

/**
 * A simulated table with browsers at it. Nothing travels by itself: `deliver` takes every message to the server and
 * every answer back, so that a test can say what crosses on the way.
 */
export class ServedTable<State extends SharedBetState<ChipBets>, Rules extends RuleSet<Rules>> {
    public readonly timers = new FakeTimers();
    public readonly browsers: Browser[] = [];
    private readonly answers = new Map<string, Message>();

    public constructor(public readonly table: SimulatedTable<State, Rules>) {
        table.onChange = () => {
            for (const browser of this.browsers.filter(({ isSeated }) => isSeated)) {
                if (table.seatIdOf(browser.guestId) === null) {
                    browser.isSeated = false;
                    continue;
                }
                table.events.forEach((event) => browser.queue({ type: "event", event }));
                browser.queue({ type: "private_state", state: table.privateState(browser.guestId) });
            }
        };
    }

    public async open(
        guestId: string,
        openSession: (client: OnlineClient<SharedBetViews>, timers: FakeTimers) => Session,
    ): Promise<Browser> {
        const browser = new Browser(guestId, this.timers, openSession);
        this.browsers.push(browser);
        await browser.connect();
        this.deliver();
        return browser;
    }

    /** Takes every message to the server, in order, and nothing back. */
    public deliverRequests(): void {
        for (const browser of this.browsers) {
            browser.takeSent().forEach((message) => this.serve(browser, message));
        }
    }

    /** Takes messages both ways until there are none. */
    public deliver(): void {
        do {
            this.deliverRequests();
            this.browsers.forEach((browser) => browser.receiveQueued());
        } while (this.browsers.some(({ isWaiting }) => isWaiting));
    }

    /** Lets time pass everywhere, with messages travelling every 50 ms. */
    public wait(ms: number): void {
        for (let left = ms; left > 0; left -= 50) {
            const step = Math.min(left, 50);
            this.timers.runFor(step);
            this.table.wait(step);
            this.deliver();
        }
    }

    private serve(browser: Browser, message: Record<string, unknown>): void {
        const { table } = this;
        const { guestId } = browser;
        const serverNowMs = table.nowMs;
        if (message.type === "hello") {
            const result = table.sit(guestId);
            expect(result.ok).toBe(true);
            browser.isSeated = true;
            browser.queue({ type: "welcome", protocolVersion: PROTOCOL_VERSION, guestId, tableId: "t", serverNowMs });
        }
        if (message.type === "hello" || message.type === "request_snapshot") {
            browser.queue({ type: "snapshot", snapshot: table.snapshot });
            browser.queue({ type: "private_state", state: table.privateState(guestId) });
            return;
        }
        const requestId = String(message.requestId);
        const known = this.answers.get(requestId);
        if (known !== undefined) {
            browser.queue(known);
            return;
        }
        const before = browser.queued;
        const result = table.act(guestId, message as unknown as TableAction);
        if (result.ok) {
            const answer: Message = { type: "action_ack", requestId, seq: table.snapshot.seq, serverNowMs };
            this.answers.set(requestId, answer);
            browser.queue(answer, before);
        } else {
            const { code, message: text } = result;
            browser.queue({ type: "action_error", requestId, code, message: text, serverNowMs });
        }
    }
}

type Session = Pick<OnlineSharedBetSession<ChipBets, never, never>, "listen" | "dispose">;

export class Browser {
    public readonly client: OnlineClient<SharedBetViews>;
    public readonly session: Session;
    public readonly heard: string[] = [];
    public isSeated = false;
    private socket: FakeSocket | null = null;
    private readCount = 0;
    private readonly inbox: Message[] = [];

    public constructor(
        public readonly guestId: string,
        timers: FakeTimers,
        openSession: (client: OnlineClient<SharedBetViews>, timers: FakeTimers) => Session,
    ) {
        this.client = new OnlineClient<SharedBetViews>({
            serviceUrl: "https://game.example/mp",
            fetchFn: async () => jsonResponse({ guestId, balanceCents: 0, hasRecoveryCode: false }),
            webSocketFactory: (url) => {
                this.readCount = 0;
                this.socket = new FakeSocket(url);
                return this.socket;
            },
            timers,
            randomFn: () => 0,
        });
        this.session = openSession(this.client, timers);
        const listener: SharedBetListener = {
            onChange: () => undefined,
            onRound: (toss, thrower) => {
                const throwText = toss === null ? "" : ` ${toss.direction},${toss.strength}`;
                this.heard.push(`round${throwText}${thrower === null ? "" : ` by ${thrower.seatIndex}`}`);
            },
            onRestore: () => this.heard.push("restore"),
            onRefuse: (message) => this.heard.push(`refuse ${message}`),
        };
        this.session.listen(listener);
    }

    public async connect(): Promise<void> {
        void this.client.connect();
        await this.openSocket();
    }

    /** Finishes a connection that the client has started. */
    public readonly openSocket = async (): Promise<void> => {
        await flushAsync();
        this.socket?.open();
    };

    public drop(): void {
        this.isSeated = false;
        this.inbox.length = 0;
        this.takeSent();
        this.socket?.serverClose();
    }

    public get queued(): number {
        return this.inbox.length;
    }

    public get isWaiting(): boolean {
        return this.inbox.length > 0 || (this.socket?.sent.length ?? 0) > this.readCount;
    }

    public queue(message: Message, at = this.inbox.length): void {
        this.inbox.splice(at, 0, message);
    }

    public takeSent(): Record<string, unknown>[] {
        const all = this.socket?.messages() ?? [];
        const fresh = all.slice(this.readCount);
        this.readCount = all.length;
        return fresh;
    }

    public receiveQueued(): void {
        for (let next = this.inbox.shift(); next !== undefined; next = this.inbox.shift()) {
            this.socket?.receive(next);
        }
    }
}
