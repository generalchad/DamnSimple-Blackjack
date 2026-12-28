/** How long players get at every online table, whatever the game. */

export const BETTING_WINDOW_MS = 15_000;
/** How long a seat waits for a player whose connection dropped. */
export const DISCONNECT_GRACE_MS = 30_000;
/** How long a seat waits for a player who went to the Cashier. */
export const CASHIER_HOLD_MS = 60_000;
export const EMPTY_TABLE_CLOSE_MS = 60_000;
/** Betting windows in a row that a connected player can let pass before the seat goes to someone else. */
export const MISSED_WINDOWS_LIMIT = 2;
