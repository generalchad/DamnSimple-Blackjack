import { PebbleMove, PebbleRules, PEBBLES, PebbleState } from "../../core/__tests__/pebbles";
import type { OnlineConnectionStatus } from "../../game/TableSession";
import { SimulatedMatch } from "../../multiplayer/__tests__/simulatedMatch";
import type { MatchEvent, MatchSnapshot, Pose } from "../../multiplayer/MatchProtocol";
import type { MatchViews, TableClientMessage } from "../../multiplayer/Protocol";
import { MATCH_WAIT_MS } from "../../multiplayer/TableTimes";
import type { OnlineClient } from "../OnlineClient";
import { OnlineMatchSession } from "../OnlineMatchSession";

type Listener<Args extends unknown[]> = (...args: Args) => void;

/** Stands in for the connection, which has tests of its own, and lets a test say when each message arrives. */
class FakeClient {
    public status: OnlineConnectionStatus = "connected";
    public readonly sent: TableClientMessage[] = [];
    public snapshot: Listener<[MatchSnapshot]> = () => undefined;
    public event: Listener<[MatchEvent]> = () => undefined;
    public privateState: Listener<[{ seatId: string }]> = () => undefined;
    public error: Listener<[string, string, string | null]> = () => undefined;
    public changed: Listener<[]> = () => undefined;
    public pose: Listener<[seatId: string, pose: Pose]> = () => undefined;
    public readonly shownPoses: Pose[] = [];

    constructor(private readonly match: SimulatedMatch) {}

    public getConnectionStatus = () => this.status;
    public getServerNowMs = () => this.match.nowMs;
    public onSnapshot = (listener: FakeClient["snapshot"]) => this.keep(() => (this.snapshot = listener));
    public onEvent = (listener: FakeClient["event"]) => this.keep(() => (this.event = listener));
    public onPrivateState = (listener: FakeClient["privateState"]) => this.keep(() => (this.privateState = listener));
    public onActionError = (listener: FakeClient["error"]) => this.keep(() => (this.error = listener));
    public onConnectionStateChanged = (listener: () => void) => this.keep(() => (this.changed = listener));
    public onStateChange = () => () => undefined;
    public onPose = (listener: FakeClient["pose"]) => this.keep(() => (this.pose = listener));

    public sendAction(build: (requestId: string) => TableClientMessage): string {
        const requestId = `q-${this.sent.length + 1}`;
        this.sent.push(build(requestId));
        return requestId;
    }

    public sendPose(pose: Pose): void {
        this.shownPoses.push(pose);
    }

    private keep(set: () => void): () => void {
        set();
        return () => undefined;
    }
}

let match: SimulatedMatch;
let client: FakeClient;
let session: OnlineMatchSession<PebbleState, PebbleMove, PebbleRules>;
let heard: string[];

function arrive(): void {
    client.snapshot(match.view);
    client.privateState({ seatId: match.idOf("ann") });
}

/** Tells the player what the table did last. */
function tell(played: MatchEvent["played"] = null): void {
    const { seq, tableId, serverNowMs, ...table } = match.view;
    client.event({ type: "match_updated", seq, tableId, serverNowMs, table, played });
}

beforeEach(() => {
    match = SimulatedMatch.ofPebbles();
    client = new FakeClient(match);
    session = new OnlineMatchSession(PEBBLES, client as unknown as OnlineClient<MatchViews>);
    heard = [];
    session.listen({
        onChange: () => undefined,
        onMove: ({ move, before, after }) => heard.push(`took ${move.take}: ${before.left}-${after.left}`),
        onRestore: () => heard.push("restore"),
        onRefuse: (message) => heard.push(message),
        onPose: (seatId, pose) => heard.push(`${seatId} at ${pose.join()}`),
    });
    match.sit("ann");
    match.sit("bo");
    arrive();
});

it("passes on what everyone at the table does with their hands and feet", () => {
    client.pose("s-2", [1, 250, -40]);
    expect(heard.at(-1)).toBe("s-2 at 1,250,-40");
    session.sendPose([0, 10, 20]);
    expect(client.shownPoses).toEqual([[0, 10, 20]]);
    expect(client.sent).toEqual([]);
});

it("sends a move once, and shows it when the server has made it", () => {
    match.ready("ann", "bo");
    tell();
    expect(session.move({ take: 2 })).toBe(true);
    expect(session.move({ take: 2 })).toBe(false);
    expect(client.sent).toEqual([
        { type: "match_move", move: { take: 2 }, requestId: "q-1", roundId: "m-1-0", seatId: "s-1" },
    ]);
    match.move("ann", { take: 2 });
    tell(match.moves.at(-1));
    expect(heard).toEqual(["restore", "took 2: 10-8"]);
    expect(session.canMove).toBe(false);
});

it("keeps the match as it is while seats come and go, so that the player goes on aiming", () => {
    match.ready("ann", "bo");
    tell();
    const { state } = session;
    client.snapshot(JSON.parse(JSON.stringify(match.view)));
    expect(session.state).toBe(state);
    match.move("ann", { take: 2 });
    tell(match.moves.at(-1));
    expect(session.state).not.toBe(state);
});

it("lets the player try again after a refusal or a break", () => {
    match.ready("ann", "bo");
    tell();
    session.move({ take: 2 });
    client.error("ILLEGAL_ACTION", "No.", "q-1");
    expect(heard.at(-1)).toBe("No.");
    session.move({ take: 1 });
    client.status = "reconnecting";
    client.changed();
    expect(session.move({ take: 1 })).toBe(false);
    client.status = "connected";
    client.changed();
    arrive();
    expect(heard.at(-1)).toBe("restore");
    expect(session.move({ take: 1 })).toBe(true);
});

it("knows when the player may decide about somebody who is away", () => {
    match.ready("ann", "bo");
    match.drop("bo");
    tell();
    expect(session.seatToDecideOn).toBeNull();
    match.wait(MATCH_WAIT_MS);
    expect(session.seatToDecideOn?.seatId).toBe(match.idOf("bo"));
    session.choose(match.idOf("bo"), "computer");
    expect(client.sent.at(-1)).toMatchObject({ type: "match_choice", choice: "computer" });
});
