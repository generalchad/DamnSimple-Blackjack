// src/scenes/gamescene-ts
import { Scene, Engine, Vector3, Color4 } from "@babylonjs/core";
import { BlackjackGame } from "../game/BlackjackGame";
import { GameUI } from "../ui/GameUI";
import { DebugManager } from "../debug/DebugManager";
import { TableEnvironment } from "./components/TableEnvironment";
import { CardVisualizer } from "./components/CardVisualizer";
import { GameController } from "./components/GameController";
import { Constants, QualityLevel, UIScaleLevel, UIScaleSettings } from "../Constants";
import { DefaultDeckPositionXZ } from "./LayoutConstants";
import { Logger } from "../utils/Logger";

export class GameScene {
    private scene: Scene;
    private blackjackGame: BlackjackGame;
    private gameUI: GameUI;
    private debugManager: DebugManager;
    private tableEnvironment: TableEnvironment;
    private cardVisualizer: CardVisualizer;
    private gameController: GameController;
    private engine: Engine;

    constructor(engine: Engine, canvas: HTMLCanvasElement, onOpenSettings: () => void) {
        Logger.debug("GameScene constructor called");
        this.engine = engine;
        this.scene = new Scene(engine);
        this.scene.clearColor = new Color4(0.1, 0.1, 0.1, 1); // Dark background for the game scene

        // --- Order of Initialization ---
        // 1. Core Game Logic
        Logger.debug("[GS] Creating BlackjackGame...");
        this.blackjackGame = new BlackjackGame();
        Logger.debug("[GS] BlackjackGame created.");

        // 2. Visualizers (needs scene, game logic, conceptual deck position XZ)
        //    Pass the default XZ position from constants.
        Logger.debug("[GS] Creating CardVisualizer...");
        this.cardVisualizer = new CardVisualizer(
            this.scene,
            this.blackjackGame,
            DefaultDeckPositionXZ // Pass the XZ vector from constants
        );
        Logger.debug("[GS] CardVisualizer created.");


        // 3. Environment (needs scene, needs CardVisualizer for deck box creation)
        Logger.debug("[GS] Creating TableEnvironment...");
        // TableEnvironment constructor will use its internal deckPosition (from Constants)
        // and create the visual box there using CardVisualizer.
        this.tableEnvironment = new TableEnvironment(this.scene, this.cardVisualizer);
        Logger.debug("[GS] TableEnvironment created.");


        // 4. UI (depends on scene, game logic, needs callbacks)
        Logger.debug("[GS] Creating GameUI...");
        this.gameUI = new GameUI(
            this.scene,
            this.blackjackGame,
            onOpenSettings,
            this.clearTable.bind(this),
            () => this.gameController?.isAnimating() ?? false
        );
        Logger.debug("[GS] GameUI created.");

        // 5. Debug Manager (must be created before controller)
        Logger.debug("[GS] Creating DebugManager...");
        this.debugManager = new DebugManager(this, this.cardVisualizer, this.blackjackGame); // Pass BlackjackGame
        Logger.debug("[GS] DebugManager created.");


        // 6. Controller (depends on all above, orchestrates interactions)
        Logger.debug("[GS] Creating GameController...");
        this.gameController = new GameController(
            this.scene,
            this.blackjackGame,
            this.gameUI,
            this.cardVisualizer,
            this.debugManager // Pass the debug manager
        );
        Logger.debug("[GS] GameController created.");


        Logger.debug("GameScene construction complete.");
        // Initial update/restore logic is handled within GameController constructor
    }

    public clearTable(): void {
        this.gameController.clearTable();
    }

    public update(): void {
        this.gameController.update();
    }

    /**
     * Applies a new graphics quality setting to the scene's components.
     * @param level The quality level to apply.
     */
    public applyGraphicsQualitySetting(level: QualityLevel): void {
        if (this.cardVisualizer) {
            Logger.debug(`[GameScene] Applying graphics quality: ${level}`);
            this.cardVisualizer.setQualityLevel(level);
            // Clear existing card meshes to force them to be recreated with new materials/textures
            this.cardVisualizer.clearTable();
            // Force a re-render of cards to apply new textures immediately
            this.cardVisualizer.renderCards(true);
            Logger.debug(`[GameScene] Graphics quality applied and cards re-rendered.`);
        }
    }

    /**
     * Applies a new UI scale setting to the scene's UI components.
     * @param level The UI scale level to apply.
     */
    public applyUIScaleSetting(level: UIScaleLevel): void {
        if (this.gameUI) {
            const scaleFactor = UIScaleSettings[level].scale;
            this.gameUI.applyUIScale(scaleFactor);
        }
    }

    // --- Getters ---
    public getGameUI(): GameUI { return this.gameUI; }
    public getScene(): Scene { return this.scene; }
    public getBlackjackGame(): BlackjackGame { return this.blackjackGame; }

    public dispose(): void {
        Logger.debug("Disposing GameScene");
        this.gameUI?.dispose();
        this.debugManager?.dispose();
        this.cardVisualizer?.clearTable();
        this.tableEnvironment?.dispose();
        this.scene.dispose();
        Logger.debug("GameScene disposed.");
    }
}
