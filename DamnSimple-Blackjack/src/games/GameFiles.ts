import type { Scene } from "@babylonjs/core/scene";
import type { StationKindId } from "../casino/floor/StationKinds";
import type { CasinoFloorScene } from "../scenes/CasinoFloorScene";
import type { GameSceneOptions } from "../scenes/GameScene";
import type { StationScene } from "../scenes/StationScene";
import type { HudHost } from "../ui/HudHost";
import { loadWithRetries } from "../utils/loadWithRetries";

/** Everything a game is opened with. */
export interface GamePlace {
    readonly kind: PlayableGame;
    readonly scene: Scene;
    readonly hud: HudHost;
    readonly onOpenSettings: () => void;
    readonly options: GameSceneOptions;
}

export type OpenGame = (place: GamePlace) => StationScene;

async function loadBlackjack(): Promise<OpenGame> {
    const { GameScene } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-blackjack" */ "../scenes/GameScene"),
    );
    return ({ scene, hud, onOpenSettings, options }) => new GameScene(scene, hud, onOpenSettings, options);
}

async function loadSlots(): Promise<OpenGame> {
    const { SlotScene } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-slots" */ "../scenes/SlotScene"),
    );
    return (place) => new SlotScene(place);
}

async function loadBaccarat(): Promise<OpenGame> {
    const { BaccaratScene } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-baccarat" */ "../scenes/BaccaratScene"),
    );
    return (place) => new BaccaratScene(place);
}

/** Loads the casino floor, which every visit starts on. */
export async function loadCasinoFloor(): Promise<typeof CasinoFloorScene> {
    const floor = await loadWithRetries(
        () => import(/* webpackChunkName: "game-floor" */ "../scenes/CasinoFloorScene"),
    );
    return floor.CasinoFloorScene;
}

/**
 * Loads the code of one game. Each game is a file of its own, so the page starts without waiting for games
 * nobody has opened. The service worker saves every file named `game-` for offline play.
 */
export const GAME_LOADERS = {
    blackjack: loadBlackjack,
    baccarat: loadBaccarat,
    "slots-classic": loadSlots,
    "slots-video": loadSlots,
} satisfies Partial<Record<StationKindId, () => Promise<OpenGame>>>;

export type PlayableGame = keyof typeof GAME_LOADERS;

export function isPlayable(kind: StationKindId): kind is PlayableGame {
    return kind in GAME_LOADERS;
}

/** The games that a player can join others in. */
const ONLINE_GAMES: readonly StationKindId[] = ["blackjack"];

export function hasOnlineTables(kind: StationKindId): boolean {
    return ONLINE_GAMES.includes(kind);
}
