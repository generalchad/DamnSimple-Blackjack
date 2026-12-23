import type { Engine } from "@babylonjs/core/Engines/engine";
import type { Scene } from "@babylonjs/core/scene";
import type { BlackjackGame } from "../game/BlackjackGame";
import type { MapEditor } from "../editor/MapEditor";
import type { CasinoFloorScene } from "../scenes/CasinoFloorScene";
import type { CardVisualizer } from "../scenes/components/CardVisualizer";
import type { GameUI } from "../ui/GameUI";
import type { DebugManager } from "./DebugManager";

/** The browser window with the handles a development build puts on it for the console. */
export type DebugWindow = Window & {
    engine?: Engine;
    casinoFloor?: CasinoFloorScene;
    mapEditor?: MapEditor;
    debug?: DebugManager;
    game?: BlackjackGame;
    scene?: Scene;
    cardViz?: CardVisualizer;
    gameUI?: GameUI;
};
