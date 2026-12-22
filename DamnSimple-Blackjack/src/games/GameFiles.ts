import { loadWithRetries } from "../utils/loadWithRetries";

/**
 * Loads the code of one game. Each game is a file of its own, so the page starts without waiting for games
 * nobody has opened. The service worker saves every file named `game-` for offline play.
 */
export const GAME_LOADERS = {
    blackjack: () => loadWithRetries(() => import(/* webpackChunkName: "game-blackjack" */ "../scenes/GameScene")),
};
