// src/scenes/components/GameController.ts
import { Scene } from "@babylonjs/core/scene";
import { BlackjackGame, HandModificationUpdate } from "../../game/BlackjackGame";
import { NOOP_ANIMATION_SINK } from "../../game/animation";
import { GameState } from "../../game/GameState";
import { GameUI } from "../../ui/GameUI";
import { CardVisualizer } from "./CardVisualizer";
import { Logger } from "../../utils/Logger";

export class GameController {
    private scene: Scene;
    private blackjackGame: BlackjackGame;
    private gameUI: GameUI;
    private cardVisualizer: CardVisualizer;
    private onDebugRefresh: () => void;
    private disposed = false;

    constructor(
        scene: Scene,
        blackjackGame: BlackjackGame,
        gameUI: GameUI,
        cardVisualizer: CardVisualizer,
        onDebugRefresh: () => void,
    ) {
        this.scene = scene;
        this.blackjackGame = blackjackGame;
        this.gameUI = gameUI;
        this.cardVisualizer = cardVisualizer;
        this.onDebugRefresh = onDebugRefresh;
        Logger.debug("[Controller] Initializing...");

        this.blackjackGame.setAnimationSink({
            cardDealt: async (card, indexInHand, isPlayer, handIndex, faceUp) => {
                await this.cardVisualizer.createCardMesh(card, indexInHand, isPlayer, handIndex, faceUp);
                this.onDebugRefresh();
                this.update();
            },
            renderCards: async () => {
                await this.cardVisualizer.renderCards(false);
                this.onDebugRefresh();
                this.update();
            },
            flipCard: async (card) => {
                await card.flip();
                this.onDebugRefresh();
                this.update();
            },
        });
        Logger.debug("[Controller] BlackjackGame animation sink registered.");

        this.blackjackGame.onStateUpdated = () => {
            if (this.blackjackGame.getGameState() === GameState.GameOver) {
                void this.cardVisualizer.renderCards(false);
            }
            this.onDebugRefresh();
            this.update();
        };

        this.blackjackGame.onHandModified = this.onHandModified.bind(this);
        Logger.debug("[Controller] BlackjackGame onHandModified callback set.");

        // --- Game State Restoration ---
        if (this.blackjackGame.getGameState() !== GameState.Initial) {
            Logger.debug(
                `%c[Controller] Game state was restored: ${GameState[this.blackjackGame.getGameState()]}`,
                "color: blue; font-weight: bold;",
            );
            this.scene.executeWhenReady(async () => {
                if (this.disposed) {
                    return;
                }
                Logger.debug("[Controller] Scene ready, rendering restored cards...");
                await this.cardVisualizer.renderCards(true);
                this.update();
                await this.blackjackGame.getGameActions().resumeRestoredRound();
                this.update();
            });
        } else {
            Logger.debug("[Controller] Starting in Initial state. Performing initial UI update.");
            this.update();
        }
        Logger.debug("[Controller] Initialization complete.");
    }

    /** Stops drawing the game, because its table is going away. */
    public dispose(): void {
        this.disposed = true;
        this.blackjackGame.setAnimationSink(NOOP_ANIMATION_SINK);
        this.blackjackGame.onStateUpdated = null;
        this.blackjackGame.onHandModified = null;
    }

    /** Handles the notification that a hand has been logically modified. */
    private onHandModified(update: HandModificationUpdate): void {
        const type = update.type;
        const target = update.isPlayer ? `Player Hand ${update.handIndex}` : "Dealer";
        Logger.debug(
            `%c[Controller] <<< onHandModified called. Type: ${type}, Target: ${target}`,
            "color: #FF6347; font-weight: bold;",
        );

        this.onDebugRefresh();
        this.update();
    }

    public update(): void {
        let animating = this.isAnimating();
        const currentGameState = this.blackjackGame.getGameState();

        if (currentGameState === GameState.GameOver) {
            animating = false;
        }
        this.gameUI.update(animating);
    }

    public clearTable(): void {
        this.cardVisualizer.clearTable();
    }

    public isAnimating(): boolean {
        return this.cardVisualizer.isAnimationInProgress();
    }
}
