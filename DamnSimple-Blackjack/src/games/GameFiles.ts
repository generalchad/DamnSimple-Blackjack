import type { Scene } from "@babylonjs/core/scene";
import type { FloorLayout } from "../casino/floor/FloorLayout";
import type { StationKindId } from "../casino/floor/StationKinds";
import type { CasinoFloorScene } from "../scenes/CasinoFloorScene";
import type { GameOptions, StationScene } from "../scenes/StationScene";
import type { HudHost } from "../ui/HudHost";
import { loadWithRetries } from "../utils/loadWithRetries";

/** Everything a game is opened with. */
export interface GamePlace {
    readonly kind: PlayableGame;
    readonly scene: Scene;
    readonly hud: HudHost;
    readonly onOpenSettings: () => void;
    readonly options: GameOptions;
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

async function loadTouchSlot(): Promise<OpenGame> {
    const { TouchSlotScene } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-touch-slots" */ "../scenes/TouchSlotScene"),
    );
    return (place) => new TouchSlotScene(place);
}

async function loadBaccarat(): Promise<OpenGame> {
    const { BaccaratScene } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-baccarat" */ "../scenes/BaccaratScene"),
    );
    return (place) => new BaccaratScene(place);
}

async function loadCraps(): Promise<OpenGame> {
    const { CrapsScene } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-craps" */ "../scenes/CrapsScene"),
    );
    return (place) => new CrapsScene(place);
}

async function loadPool(): Promise<OpenGame> {
    const { openPool } = await loadWithRetries(() => import(/* webpackChunkName: "game-pool" */ "../scenes/PoolScene"));
    return openPool;
}

async function loadDarts(): Promise<OpenGame> {
    const { openDarts } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-darts" */ "../scenes/DartsScene"),
    );
    return openDarts;
}

async function loadCrokinole(): Promise<OpenGame> {
    const { openCrokinole } = await loadWithRetries(
        () => import(/* webpackChunkName: "game-crokinole" */ "../scenes/CrokinoleScene"),
    );
    return openCrokinole;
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
const LOADERS = {
    blackjack: loadBlackjack,
    baccarat: loadBaccarat,
    craps: loadCraps,
    "slots-classic": loadSlots,
    "slots-video": loadSlots,
    "slots-touch": loadTouchSlot,
    pool: loadPool,
    darts: loadDarts,
    crokinole: loadCrokinole,
} satisfies Partial<Record<StationKindId, () => Promise<OpenGame>>>;

export type PlayableGame = keyof typeof LOADERS;

export function isPlayable(kind: StationKindId): kind is PlayableGame {
    return kind in LOADERS;
}

/** Whether there is anything to play on a floor, so that the elevator goes there. */
export function hasGames({ stations }: FloorLayout): boolean {
    return stations.some(({ kind }) => isPlayable(kind));
}

export function loadGame(game: PlayableGame): Promise<OpenGame> {
    return LOADERS[game]();
}
