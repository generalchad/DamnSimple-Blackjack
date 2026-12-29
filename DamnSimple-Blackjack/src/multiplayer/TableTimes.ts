/** How long players get at every online table, whatever the game. */

export const BETTING_WINDOW_MS = 15_000;
/** How long a seat waits for a player whose connection dropped. */
export const DISCONNECT_GRACE_MS = 30_000;
/** How long a seat waits for a player who went to the Cashier. */
export const CASHIER_HOLD_MS = 60_000;
export const EMPTY_TABLE_CLOSE_MS = 60_000;
/** Rounds in a row that a connected player can sit out before the seat goes to someone else. */
export const MISSED_WINDOWS_LIMIT = 2;

/** How long a match waits for a player who dropped before the others may choose what to do. */
export const MATCH_WAIT_MS = 120_000;
/** Moves in a row that the computer makes for a player who runs out of time, before they count as gone. */
export const MISSED_MOVES_LIMIT = 3;
/** How long a match may stand still with nobody carrying it on. */
export const ABANDONED_MATCH_MS = 600_000;
/** How long a player who is ready waits for one who is not. */
export const READY_WINDOW_MS = 180_000;
/** How long the computer seems to think, so that a player can follow what it does. */
export const COMPUTER_THINKS_MS = 900;
