// src/scenes/components/GameController.ts
import { Scene } from "@babylonjs/core";
import { BlackjackGame, HandModificationUpdate } from "../../game/BlackjackGame";
import { GameResult, GameState } from "../../game/GameState";
import { GameUI } from "../../ui/GameUI";
import { CardVisualizer } from "./CardVisualizer";
import { DebugManager } from "../../debug/DebugManager";
import { Logger } from "../../utils/Logger";

export class GameController {
    private scene: Scene;
    private blackjackGame: BlackjackGame;
    private gameUI: GameUI;
    private cardVisualizer: CardVisualizer;
    private debugManager: DebugManager;

    constructor(
        scene: Scene,
        blackjackGame: BlackjackGame,
        gameUI: GameUI,
        cardVisualizer: CardVisualizer,
        debugManager: DebugManager,
    ) {
        this.scene = scene;
        this.blackjackGame = blackjackGame;
        this.gameUI = gameUI;
        this.cardVisualizer = cardVisualizer;
        this.debugManager = debugManager;
        Logger.debug("[Controller] Initializing...");

        this.blackjackGame.setAnimationSink({
            cardDealt: async (card, indexInHand, isPlayer, handIndex, faceUp) => {
                await this.cardVisualizer.createCardMesh(card, indexInHand, isPlayer, handIndex, faceUp);
                this.debugManager.updateDebugHandDisplay();
                this.update();
            },
            renderCards: async () => {
                await this.cardVisualizer.renderCards(false);
                this.debugManager.updateDebugHandDisplay();
                this.update();
            },
            flipCard: async (card) => {
                await card.flip();
                this.debugManager.updateDebugHandDisplay();
                this.update();
            },
        });
        Logger.debug("[Controller] BlackjackGame animation sink registered.");

        this.blackjackGame.onStateUpdated = () => {
            if (this.blackjackGame.getGameState() === GameState.GameOver) {
                void this.cardVisualizer.renderCards(false);
            }
            this.debugManager.updateDebugHandDisplay();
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
                Logger.debug("[Controller] Scene ready, rendering restored cards...");
                await this.cardVisualizer.renderCards(true);
                this.update();

                const currentGameState = this.blackjackGame.getGameState();
                if (currentGameState === GameState.DealerTurn) {
                    Logger.debug("[Controller] Restored into DealerTurn, initiating dealer logic.");
                    const dealerHand = this.blackjackGame.getDealerHand();
                    if (dealerHand.length > 0 && !dealerHand[0].isFaceUp()) {
                        Logger.debug("[Controller] Restored dealer hole card is face down. Flipping visually.");
                        await dealerHand[0].flip();
                    }
                    await this.blackjackGame.getGameActions().executeDealerTurn();
                } else if (currentGameState === GameState.PlayerTurn) {
                    const activeHand = this.blackjackGame.getActivePlayerHandInfo();
                    if (activeHand && this.blackjackGame.getPlayerScore() > 21 && !activeHand.isResolved) {
                        Logger.warn(
                            "[Controller] Restored into PlayerTurn but active hand is bust and not resolved. Resolving now.",
                        );
                        activeHand.isResolved = true;
                        activeHand.result = GameResult.DealerWins;
                        await this.blackjackGame.getGameActions().proceedToNextActionOrEndGame();
                        this.update();
                    } else {
                        Logger.debug("[Controller] Restored into PlayerTurn. UI updated.");
                    }
                } else {
                    Logger.debug(`[Controller] Restored into state ${GameState[currentGameState]}. UI updated.`);
                }
            });
        } else {
            Logger.debug("[Controller] Starting in Initial state. Performing initial UI update.");
            this.update();
        }
        Logger.debug("[Controller] Initialization complete.");
    }

    /** Handles the notification that a hand has been logically modified. */
    private onHandModified(update: HandModificationUpdate): void {
        const type = update.type;
        const target = update.isPlayer ? `Player Hand ${update.handIndex}` : "Dealer";
        Logger.debug(
            `%c[Controller] <<< onHandModified called. Type: ${type}, Target: ${target}`,
            "color: #FF6347; font-weight: bold;",
        );

        this.debugManager.updateDebugHandDisplay();
        this.update();
    }

    public startNewGame(_bet: number = 10): void {
        Logger.warn(
            "[Controller] startNewGame was called directly. This should be handled via BlackjackGame instance.",
        );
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
