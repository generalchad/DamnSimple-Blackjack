import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_RULES_CONFIG } from "../../../DamnSimple-Blackjack/src/game/rules/RulesConfig";
import { requestSnapshot, serverBaseUrl, bootstrapGuest } from "./e2eHelpers";
import { closeFloor, FIRST_TABLE, sitDown, startFloor, walkIn } from "./floorHelpers";

const TABLE_ID = "table-7";
const BET_CENTS = 2_500;

/** Written by the service as it was before tables named their game: a player with a `$25` bet, in the middle of a turn. */
function readOldTable(guestId: string): string {
    const saved = readFileSync(join(__dirname, "fixtures", "blackjack-table-before-games.json"), "utf8");
    return saved.replaceAll("GUEST", guestId);
}

afterEach(closeFloor);

it("gives a player their seat, cards and bet back from a table saved before tables named their game", async () => {
    const before = await startFloor();
    const session = await bootstrapGuest(serverBaseUrl(before.port));
    const { connection } = before.database;
    connection
        .prepare("UPDATE guests SET balance_cents = balance_cents - ? WHERE guest_id = ?")
        .run(BET_CENTS, session.guestId);
    const json = readOldTable(session.guestId);
    expect(JSON.parse(json)).not.toHaveProperty("game");
    connection
        .prepare("INSERT INTO tables (table_id, state_json, seq, updated_at) VALUES (?, ?, ?, ?)")
        .run(TABLE_ID, json, 1, 1);
    await before.shutdown();

    const after = await startFloor();
    const walker = await walkIn(after, session);
    expect(await sitDown(walker, FIRST_TABLE)).toBe(TABLE_ID);
    const { phase, roundId, seats, rules } = await requestSnapshot(walker.client);
    expect({ phase, rules }).toEqual({ phase: "PlayerTurns", rules: DEFAULT_RULES_CONFIG });
    expect(seats).toMatchObject([{ status: "occupied", betChips: 25, hands: [{ score: 19 }] }]);

    const { seatId, hands } = seats[0];
    walker.client.send({ type: "stand", requestId: "stand-1", roundId, seatId, handId: hands[0].handId });
    await walker.client.waitForType("event", ({ event }) => event.type === "round_settled");

    expect(after.guests.getGuest(session.guestId)?.balanceCents).toBe(session.balanceCents + BET_CENTS);
    const row = after.database.connection.prepare("SELECT state_json AS json FROM tables").get() as { json: string };
    expect(JSON.parse(row.json)).toMatchObject({ game: "blackjack" });
});
