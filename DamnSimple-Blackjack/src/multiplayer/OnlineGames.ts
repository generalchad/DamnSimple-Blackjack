// src/multiplayer/OnlineGames.ts
import { BLACKJACK_TABLE_GAME } from "./BlackjackTableGame";
import { CRAPS_TABLE_GAME } from "./CrapsTableGame";
import type { TableGames } from "./TableGame";

/**
 * Every game with online tables. This is the only place where the shared code meets a game: to put another one online,
 * write its `TableGame`, add it here, and add its station to `ONLINE_GAMES` in `StationKinds`.
 */
const GAMES = [BLACKJACK_TABLE_GAME, CRAPS_TABLE_GAME] as const;

/** A table of any of these games. */
export type OnlineTable = ReturnType<(typeof GAMES)[number]["createTable"]>;

export const TABLE_GAMES: TableGames = new Map(GAMES.map((game) => [game.id, game]));
