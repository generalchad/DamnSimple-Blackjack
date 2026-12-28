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

/** Craps is not open to players yet, so only the dev server has its table. */
const loadCraps =
    process.env.NODE_ENV === "production"
        ? undefined
        : async (): Promise<OpenGame> => {
              const { CrapsScene } = await loadWithRetries(
                  () => import(/* webpackChunkName: "game-craps" */ "../scenes/CrapsScene"),
              );
              return (place) => new CrapsScene(place);
          };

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
const LOADERS = {
    blackjack: loadBlackjack,
    baccarat: loadBaccarat,
    craps: loadCraps,
    "slots-classic": loadSlots,
    "slots-video": loadSlots,
} satisfies Partial<Record<StationKindId, (() => Promise<OpenGame>) | undefined>>;

export type PlayableGame = keyof typeof LOADERS;

export function isPlayable(kind: StationKindId): kind is PlayableGame {
    return LOADERS[kind as PlayableGame] !== undefined;
}

export async function loadGame(game: PlayableGame): Promise<OpenGame> {
    const load = LOADERS[game];
    if (load === undefined) {
        throw new Error(`${game} cannot be played yet.`);
    }
    return load();
}
