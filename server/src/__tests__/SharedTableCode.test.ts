import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
    STATION_KINDS,
    hasOnlineTables,
    isStationKind,
} from "../../../DamnSimple-Blackjack/src/casino/floor/StationKinds";
import { TABLE_GAMES } from "../../../DamnSimple-Blackjack/src/multiplayer/OnlineGames";
import { ServerShoe } from "../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { deserializeGameTable } from "../../../DamnSimple-Blackjack/src/multiplayer/TableGame";

const SERVER = join(__dirname, "..");
const CLIENT = join(__dirname, "../../../DamnSimple-Blackjack/src");
const SHARED_CODE = [
    join(SERVER, "index.ts"),
    ...["ws", "db"].flatMap((folder) =>
        readdirSync(join(SERVER, folder))
            .filter((name) => name.endsWith(".ts"))
            .map((name) => join(SERVER, folder, name)),
    ),
    join(CLIENT, "multiplayer/SeatRegistry.ts"),
    join(CLIENT, "multiplayer/TableGame.ts"),
];
/** What the shared code may import from the game's source. `OnlineGames` is its one way to the games. */
const ALLOWED = [
    /^core\//,
    /^casino\/floor\//,
    /^multiplayer\/(?:FloorProtocol|OnlineGames|Protocol|SeatRegistry|ServerShoe|TableGame)$/,
];

/** The modules a file imports from the client's source, relative to it. */
function clientImports(path: string): string[] {
    const names = [...readFileSync(path, "utf8").matchAll(/from "(\.[^"]+)"/g)].map(([, name]) => name);
    const fromServer = names.flatMap((name) => name.split("DamnSimple-Blackjack/src/")[1] ?? []);
    return path.startsWith(CLIENT) ? names.map((name) => join("multiplayer", name).replaceAll("\\", "/")) : fromServer;
}

describe("the code that every online game shares", () => {
    it.each(SHARED_CODE.map((path) => [basename(path), path]))("%s imports no game's rules", (_name, path) => {
        const forbidden = clientImports(path).filter((name) => !ALLOWED.some((pattern) => pattern.test(name)));
        expect(forbidden).toEqual([]);
    });

    it("finds the imports it checks", () => {
        expect(clientImports(join(SERVER, "ws/TableActor.ts"))).toContain("multiplayer/TableGame");
        expect(clientImports(join(CLIENT, "multiplayer/SeatRegistry.ts"))).toContain("multiplayer/OnlineGames");
        expect(clientImports(join(CLIENT, "multiplayer/BlackjackTableGame.ts"))).toContain("multiplayer/TableEngine");
    });
});

describe("the list of online games", () => {
    it("has the game of every station with online tables", () => {
        const kinds = Object.keys(STATION_KINDS).filter((id) => isStationKind(id) && hasOnlineTables(id));
        expect([...TABLE_GAMES.keys()].sort()).toEqual(kinds.sort());
    });

    it.each([...TABLE_GAMES.values()])("saves and restores a new table of $id with its game", (game) => {
        const setup = { tableConfig: {}, randomInt: () => 0, createShoe: () => ServerShoe.fromFixedDraws([], () => 0) };
        const table = game.createTable("table-1", { room: 2, stationId: "somewhere" }, setup);
        const json = game.serialize(table);

        expect(JSON.parse(json)).toMatchObject({ game: game.id });
        const restored = deserializeGameTable(TABLE_GAMES, json, () => 0);
        expect(restored).toMatchObject({ game: game.id, tableId: "table-1", place: { room: 2 } });
        expect(game.serialize(restored)).toBe(json);
    });

    it("refuses a table of a game it does not have", () => {
        expect(() => deserializeGameTable(TABLE_GAMES, '{"game":"unknown"}', () => 0)).toThrow(
            /no online game "unknown"/,
        );
    });
});
