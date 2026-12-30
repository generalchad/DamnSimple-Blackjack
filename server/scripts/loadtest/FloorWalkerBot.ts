import { RawData, WebSocket } from "ws";
import { FLOOR_TICK_MS, FloorSpot, toFloorSpot } from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import { ClientMessage, PROTOCOL_VERSION, ServerMessage } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import type { BotSession, Endpoint } from "./LoadBot";

/** Round the Concierge desk, well inside the Rotunda. */
const LOOP_RADIUS_METRES = 4;
const STEPS_PER_LOOP = 60;
/** This many steps without an answer mean that the lobby has stopped, not that it is slow. */
const MAX_UNHEARD_STEPS = 20;

/** Everything the walkers of one run record. */
export class FloorStats {
    /** From sending a step to hearing it back with everyone else's. */
    public readonly echoLatenciesMs: number[] = [];
    public updates = 0;
    public bytes = 0;
    public refused = 0;
    public readonly failures: string[] = [];
}

export interface FloorWalkerBotOptions {
    readonly name: string;
    readonly endpoint: Endpoint;
    readonly session: BotSession;
    readonly stats: FloorStats;
    readonly speed: number;
}

/** A player who only strolls round the casino floor, to load the lobby while others play. */
export class FloorWalkerBot {
    private readonly socket: WebSocket;
    private visitorId: number | null = null;
    private step = 0;
    /** Steps not heard back yet, oldest first. The lobby may answer only the latest of several. */
    private unheard: { spot: FloorSpot; sentAtMs: number }[] = [];
    private timer: NodeJS.Timeout | null = null;
    private isDone = false;

    public constructor(private readonly options: FloorWalkerBotOptions) {
        const { endpoint, session, stats, name } = options;
        this.socket = new WebSocket(`${endpoint.httpUrl.replace(/^http/, "ws")}/ws`, {
            headers: { Cookie: session.cookieHeader, Origin: endpoint.origin },
        });
        this.socket.on("open", () =>
            this.send({ type: "hello", protocolVersion: PROTOCOL_VERSION, floor: { room: null } }),
        );
        this.socket.on("message", (data) => this.handleMessage(data));
        this.socket.on("error", (error) => stats.failures.push(`${name}: socket error: ${error.message}`));
        this.socket.on("close", (code) => {
            if (!this.isDone) {
                stats.failures.push(`${name}: the lobby closed the connection with code ${code}`);
            }
            this.stop();
        });
    }

    public stop(): void {
        this.isDone = true;
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
        this.socket.terminate();
    }

    private send(message: ClientMessage): void {
        if (this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify(message));
        }
    }

    private handleMessage(data: RawData): void {
        const text = Array.isArray(data) ? Buffer.concat(data).toString() : Buffer.from(data as ArrayBuffer).toString();
        const message = JSON.parse(text) as ServerMessage;
        const { stats, name } = this.options;
        switch (message.type) {
            case "floor_state":
                this.visitorId = message.visitorId;
                // A little slower than the lobby's own pace, as a browser is.
                this.timer ??= setInterval(() => this.walk(), (FLOOR_TICK_MS * 1.2) / this.options.speed);
                break;
            case "floor_update": {
                stats.updates += 1;
                stats.bytes += text.length;
                const own = message.moved?.find(([id]) => id === this.visitorId);
                const heard = this.unheard.findIndex(({ spot }) => own?.[1] === spot.x && own[2] === spot.z);
                if (heard >= 0) {
                    stats.echoLatenciesMs.push(performance.now() - this.unheard[heard].sentAtMs);
                    this.unheard = this.unheard.slice(heard + 1);
                }
                break;
            }
            case "floor_full":
                stats.refused += 1;
                this.stop();
                break;
            case "action_error":
                stats.failures.push(`${name}: ${message.code} ${message.message}`);
                break;
            default:
                break;
        }
    }

    private walk(): void {
        if (this.unheard.length >= MAX_UNHEARD_STEPS) {
            this.options.stats.failures.push(`${this.options.name}: the lobby stopped answering`);
            this.stop();
            return;
        }
        this.step += 1;
        const angle = (this.step / STEPS_PER_LOOP) * 2 * Math.PI;
        const point = { x: Math.sin(angle) * LOOP_RADIUS_METRES, z: Math.cos(angle) * LOOP_RADIUS_METRES };
        const spot = toFloorSpot(point, angle, 0);
        this.unheard.push({ spot, sentAtMs: performance.now() });
        this.send({ type: "floor_move", ...spot });
    }
}
