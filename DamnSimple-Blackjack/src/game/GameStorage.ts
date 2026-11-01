// src/game/GameStorage.ts
// No changes needed here for the core issue, but included for completeness.
// Updated to save/load insurance state
// Updated to save/load multiple player hands and active hand index
import { Card, Suit, Rank } from "./Card"; // Import enums too
import { GameState, GameResult } from "./GameState";
import { QualityLevel, DEFAULT_QUALITY_LEVEL, QualitySettings, UIScaleLevel, UIScaleSettings, DEFAULT_UI_SCALE_LEVEL, Constants } from "../Constants";
import { PlayerHandInfo } from "./BlackjackGame"; // Import PlayerHandInfo
import { KeyValueStorage } from "../core/storage/KeyValueStorage";
import { Logger } from "../utils/Logger";

// Interface for the serialized card data
interface SerializedCard {
    suit: Suit;
    rank: Rank;
    faceUp: boolean;
    // uniqueId is not saved/needed for restoration logic itself
}

// Interface for serialized player hand info
interface SerializedPlayerHandInfo {
    id: string;
    cards: SerializedCard[];
    bet: number;
    result: GameResult;
    isResolved: boolean;
    canHit: boolean;
    isBlackjack: boolean;
    isSplitAces: boolean;
    isSplitHand?: boolean;
}


// Interface for the loaded game state structure
export interface LoadedGameState {
    gameState: GameState | null;
    currentBet: number | null; // Bet for the initial hand
    gameResult: GameResult | null; // Overall game result
    playerHands: SerializedPlayerHandInfo[] | null; // Array of player hands
    activePlayerHandIndex: number | null;
    dealerHand: SerializedCard[] | null;
    insuranceOfferOpen?: boolean;
    insuranceOfferResolved?: boolean;
    insuranceBetAmount?: number;
    insuranceTakenThisRound?: boolean;
    insuranceBetPlaced?: number;
    playerHand_legacy?: SerializedCard[] | null; // *** FIXED: For backward compatibility if old save exists
    numDecks?: number;
}


export class GameStorage {
    private static readonly storage = new KeyValueStorage("damnSimpleBlackjack_");

    private static readonly KEY_STATE = "gameState";
    private static readonly KEY_PLAYER_HANDS = "playerHands";
    private static readonly KEY_PLAYER_HAND_LEGACY = "playerHand";
    private static readonly KEY_ACTIVE_PLAYER_HAND_INDEX = "activePlayerHandIndex";
    private static readonly KEY_DEALER_HAND = "dealerHand";
    private static readonly KEY_BET = "currentBet";
    private static readonly KEY_RESULT = "gameResult";
    private static readonly KEY_FUNDS = "funds";
    private static readonly KEY_QUALITY = "qualityLevel";
    private static readonly KEY_UI_SCALE = "uiScaleLevel";
    private static readonly KEY_INSURANCE_OFFER_OPEN = "insuranceOfferOpen";
    private static readonly KEY_INSURANCE_OFFER_RESOLVED = "insuranceOfferResolved";
    private static readonly KEY_INSURANCE_TAKEN = "insuranceTaken";
    private static readonly KEY_INSURANCE_BET = "insuranceBet";
    private static readonly KEY_NUM_DECKS = "numDecks";

    private static readonly STORAGE_KEY_STATE = "damnSimpleBlackjack_gameState";
    private static readonly STORAGE_KEY_PLAYER_HANDS = "damnSimpleBlackjack_playerHands"; // Changed from playerHand
    private static readonly STORAGE_KEY_ACTIVE_PLAYER_HAND_INDEX = "damnSimpleBlackjack_activePlayerHandIndex";
    private static readonly STORAGE_KEY_DEALER_HAND = "damnSimpleBlackjack_dealerHand";
    private static readonly STORAGE_KEY_BET = "damnSimpleBlackjack_currentBet"; // Initial bet for the round
    private static readonly STORAGE_KEY_RESULT = "damnSimpleBlackjack_gameResult"; // Overall game result
    private static readonly STORAGE_KEY_FUNDS = "damnSimpleBlackjack_funds";
    private static readonly STORAGE_KEY_QUALITY = "damnSimpleBlackjack_qualityLevel";
    private static readonly STORAGE_KEY_UI_SCALE = "damnSimpleBlackjack_uiScaleLevel";
    private static readonly STORAGE_KEY_INSURANCE_OFFER_OPEN = "damnSimpleBlackjack_insuranceOfferOpen";
    private static readonly STORAGE_KEY_INSURANCE_OFFER_RESOLVED = "damnSimpleBlackjack_insuranceOfferResolved";
    private static readonly STORAGE_KEY_INSURANCE_TAKEN = "damnSimpleBlackjack_insuranceTaken";
    private static readonly STORAGE_KEY_INSURANCE_BET = "damnSimpleBlackjack_insuranceBet";
    private static readonly STORAGE_KEY_NUM_DECKS = "damnSimpleBlackjack_numDecks";

    /**
     * Saves the current game state to local storage.
     */
    public static saveGameState(
        gameState: GameState,
        currentBet: number, // Initial bet for the round
        gameResult: GameResult,
        playerHands: PlayerHandInfo[], // Array of actual PlayerHandInfo objects
        activePlayerHandIndex: number,
        dealerHand: Card[],
        insuranceOfferResolved?: boolean,
        insuranceBet?: number,
        insuranceOfferOpen?: boolean
    ): void {
        try {
            this.storage.setNumber(this.KEY_STATE, gameState);
            this.storage.setNumber(this.KEY_BET, currentBet);
            this.storage.setNumber(this.KEY_RESULT, gameResult);
            this.storage.setNumber(this.KEY_ACTIVE_PLAYER_HAND_INDEX, activePlayerHandIndex);

            if (gameState !== GameState.Initial) {
                const serializedPlayerHands: SerializedPlayerHandInfo[] = playerHands.map(handInfo => ({
                    id: handInfo.id,
                    cards: handInfo.cards.map(card => ({
                        suit: card.getSuit(),
                        rank: card.getRank(),
                        faceUp: card.isFaceUp()
                    })),
                    bet: handInfo.bet,
                    result: handInfo.result,
                    isResolved: handInfo.isResolved,
                    canHit: handInfo.canHit,
                    isBlackjack: handInfo.isBlackjack,
                    isSplitAces: handInfo.isSplitAces,
                    isSplitHand: Boolean(handInfo.isSplitHand)
                }));
                this.storage.setJSON(this.KEY_PLAYER_HANDS, serializedPlayerHands);

                const dealerHandData: SerializedCard[] = dealerHand.map(card => ({
                    suit: card.getSuit(),
                    rank: card.getRank(),
                    faceUp: card.isFaceUp()
                }));
                this.storage.setJSON(this.KEY_DEALER_HAND, dealerHandData);

                // Save insurance state
                if (insuranceOfferResolved !== undefined) {
                    this.storage.setBoolean(this.KEY_INSURANCE_OFFER_RESOLVED, insuranceOfferResolved);
                    this.storage.setBoolean(this.KEY_INSURANCE_TAKEN, insuranceOfferResolved);
                } else {
                    this.storage.remove(this.KEY_INSURANCE_OFFER_RESOLVED);
                    this.storage.remove(this.KEY_INSURANCE_TAKEN);
                }
                if (insuranceOfferOpen !== undefined) {
                    this.storage.setBoolean(this.KEY_INSURANCE_OFFER_OPEN, insuranceOfferOpen);
                } else {
                    this.storage.remove(this.KEY_INSURANCE_OFFER_OPEN);
                }
                if (insuranceBet !== undefined && insuranceBet > 0) {
                    this.storage.setNumber(this.KEY_INSURANCE_BET, insuranceBet);
                } else {
                    this.storage.remove(this.KEY_INSURANCE_BET);
                }

            } else {
                this.storage.removeKeys([
                    this.KEY_PLAYER_HANDS,
                    this.KEY_DEALER_HAND,
                    this.KEY_ACTIVE_PLAYER_HAND_INDEX,
                    this.KEY_INSURANCE_OFFER_OPEN,
                    this.KEY_INSURANCE_OFFER_RESOLVED,
                    this.KEY_INSURANCE_TAKEN,
                    this.KEY_INSURANCE_BET
                ]);
            }

        } catch (error) {
            Logger.error("Error saving game state:", error);
        }
    }

    /**
     * Clears saved hand data from local storage.
     * Useful when starting a fresh game or resetting.
     */
    public static clearSavedHands(): void {
        try {
            this.storage.removeKeys([
                this.KEY_PLAYER_HANDS,
                this.KEY_DEALER_HAND,
                this.KEY_ACTIVE_PLAYER_HAND_INDEX,
                this.KEY_INSURANCE_OFFER_OPEN,
                this.KEY_INSURANCE_OFFER_RESOLVED,
                this.KEY_INSURANCE_TAKEN,
                this.KEY_INSURANCE_BET
            ]);
            Logger.debug("Cleared saved hand, index, and insurance data.");
        } catch (error) {
            Logger.error("Error clearing saved hands/insurance:", error);
        }
    }


    /**
     * Loads the game state from local storage.
     * Returns structured data including serialized hands.
     */
    public static loadGameState(): LoadedGameState {
        const emptyState: LoadedGameState = {
            gameState: null, currentBet: null, gameResult: null,
            playerHands: null, activePlayerHandIndex: 0, dealerHand: null,
            insuranceOfferOpen: false, insuranceOfferResolved: false, insuranceBetAmount: 0,
            insuranceTakenThisRound: false, insuranceBetPlaced: 0
        };

        try {
            const savedStateStr = this.storage.getString(this.KEY_STATE);
            if (!savedStateStr) return emptyState;

            const gameState = parseInt(savedStateStr) as GameState;
            if (isNaN(gameState) || !GameState[gameState]) {
                Logger.error("Invalid saved game state value:", savedStateStr);
                this.clearAllGameData();
                return emptyState;
            }

            if (gameState === GameState.Initial) {
                return {
                    gameState: GameState.Initial, currentBet: null, gameResult: null,
                    playerHands: null, activePlayerHandIndex: 0, dealerHand: null,
                    insuranceOfferOpen: false, insuranceOfferResolved: false, insuranceBetAmount: 0,
                    insuranceTakenThisRound: false, insuranceBetPlaced: 0
                };
            }

            const savedBetStr = this.storage.getString(this.KEY_BET);
            const currentBet = savedBetStr ? parseInt(savedBetStr) : null;
            if (currentBet === null || isNaN(currentBet)) {
                Logger.error("Invalid saved bet value:", savedBetStr); return emptyState;
            }

            const savedResultStr = this.storage.getString(this.KEY_RESULT);
            const gameResult = savedResultStr ? parseInt(savedResultStr) as GameResult : null;
            if (gameResult === null || isNaN(gameResult) || !GameResult[gameResult]) {
                Logger.error("Invalid saved game result value:", savedResultStr); return emptyState;
            }

            const activePlayerHandIndexStr = this.storage.getString(this.KEY_ACTIVE_PLAYER_HAND_INDEX);
            const activePlayerHandIndex = activePlayerHandIndexStr ? parseInt(activePlayerHandIndexStr) : 0;
            if (isNaN(activePlayerHandIndex)) {
                Logger.warn("Invalid activePlayerHandIndex, defaulting to 0");
            }


            let playerHands = this.storage.getJSON<SerializedPlayerHandInfo[]>(this.KEY_PLAYER_HANDS);
            if (playerHands && (!Array.isArray(playerHands) || playerHands.some(h => !h.cards || !Array.isArray(h.cards)))) {
                playerHands = null;
            }

            // Backward compatibility for old single playerHand save
            let playerHandLegacy: SerializedCard[] | null = null;
            if (!playerHands) {
                playerHandLegacy = this.storage.getJSON<SerializedCard[]>(this.KEY_PLAYER_HAND_LEGACY);
                if (playerHandLegacy && (!Array.isArray(playerHandLegacy) || playerHandLegacy.some(c => !c.suit || !c.rank))) {
                    playerHandLegacy = null;
                }
            }


            let dealerHand = this.storage.getJSON<SerializedCard[]>(this.KEY_DEALER_HAND);
            if (dealerHand && (!Array.isArray(dealerHand) || dealerHand.some(c => !c.suit || !c.rank))) {
                dealerHand = null;
            }

            if ((!playerHands && !playerHandLegacy) || !dealerHand) {
                Logger.error("Missing or invalid hand data for active game state. Resetting.");
                this.clearAllGameData();
                return emptyState;
            }

            // Load insurance state (preferring new offer-resolved key, falling back to legacy insuranceTaken)
            const savedOfferResolved = this.storage.getBoolean(this.KEY_INSURANCE_OFFER_RESOLVED);
            const legacyInsuranceTaken = this.storage.getBoolean(this.KEY_INSURANCE_TAKEN);
            const insuranceOfferResolved = savedOfferResolved ?? legacyInsuranceTaken ?? false;
            const insuranceOfferOpen = this.storage.getBoolean(this.KEY_INSURANCE_OFFER_OPEN) ?? false;

            let insuranceBetAmount = 0;
            const insuranceBetStr = this.storage.getString(this.KEY_INSURANCE_BET);
            if (insuranceBetStr) {
                insuranceBetAmount = parseInt(insuranceBetStr);
                if (isNaN(insuranceBetAmount)) insuranceBetAmount = 0;
            }

            const savedNumDecksStr = this.storage.getString(this.KEY_NUM_DECKS);
            let numDecks = Constants.DEFAULT_NUM_DECKS;
            if (savedNumDecksStr) {
                const num = parseInt(savedNumDecksStr, 10);
                if (!isNaN(num) && num > 0 && num <= 8) {
                    numDecks = num;
                }
            }

            return {
                gameState,
                currentBet,
                gameResult,
                playerHands,
                activePlayerHandIndex,
                dealerHand,
                insuranceOfferOpen,
                insuranceOfferResolved,
                insuranceBetAmount,
                insuranceTakenThisRound: insuranceOfferResolved,
                insuranceBetPlaced: insuranceBetAmount,
                playerHand_legacy: playerHandLegacy,
                numDecks
            };

        } catch (error) {
            Logger.error("Error loading game state:", error);
            this.clearAllGameData();
            return emptyState;
        }
    }

    // --- Funds Save/Load (Moved from PlayerFunds for consistency) ---
    public static saveFunds(funds: number): void {
        try {
            this.storage.setNumber(this.KEY_FUNDS, funds);
        } catch (error) {
            Logger.error("Error saving funds:", error);
        }
    }

    public static loadFunds(defaultFunds: number): number {
        try {
            const storedFunds = this.storage.getString(this.KEY_FUNDS);
            if (storedFunds === null) {
                return defaultFunds;
            }
            const funds = parseInt(storedFunds);
            return isNaN(funds) ? defaultFunds : funds;
        } catch (error) {
            Logger.error("Error loading funds:", error);
            return defaultFunds;
        }
    }

    // --- Quality Settings Save/Load ---
    public static saveQualityLevel(level: QualityLevel): void {
        try {
            this.storage.setString(this.KEY_QUALITY, level);
        } catch (error) {
            Logger.error("Error saving quality level:", error);
        }
    }

    public static loadQualityLevel(): QualityLevel {
        try {
            const storedLevel = this.storage.getString(this.KEY_QUALITY) as QualityLevel;
            if (storedLevel && QualitySettings[storedLevel]) {
                return storedLevel;
            }
            return DEFAULT_QUALITY_LEVEL;
        } catch (error) {
            Logger.error("Error loading quality level:", error);
            return DEFAULT_QUALITY_LEVEL;
        }
    }

    // --- UI Scale Settings Save/Load ---
    public static saveUIScaleLevel(level: UIScaleLevel): void {
        try {
            this.storage.setString(this.KEY_UI_SCALE, level);
        } catch (error) {
            Logger.error("Error saving UI scale level:", error);
        }
    }

    public static loadUIScaleLevel(): UIScaleLevel {
        try {
            const storedLevel = this.storage.getString(this.KEY_UI_SCALE) as UIScaleLevel;
            if (storedLevel && UIScaleSettings[storedLevel]) {
                return storedLevel;
            }
            return DEFAULT_UI_SCALE_LEVEL;
        } catch (error) {
            Logger.error("Error loading UI scale level:", error);
            return DEFAULT_UI_SCALE_LEVEL;
        }
    }


    // --- Num Decks Save/Load ---
    public static saveNumDecks(numDecks: number): void {
        try {
            this.storage.setNumber(this.KEY_NUM_DECKS, numDecks);
        } catch (error) {
            Logger.error("Error saving num decks:", error);
        }
    }

    public static loadNumDecks(): number {
        try {
            const storedNumDecks = this.storage.getString(this.KEY_NUM_DECKS);
            if (storedNumDecks) {
                const num = parseInt(storedNumDecks, 10);
                // Assuming max 8 decks; fall back to Constants.DEFAULT_NUM_DECKS otherwise.
                if (!isNaN(num) && num > 0 && num <= 8) {
                    return num;
                }
            }
            return Constants.DEFAULT_NUM_DECKS; // Default to Constants.DEFAULT_NUM_DECKS decks
        } catch (error) {
            Logger.error("Error loading num decks:", error);
            return Constants.DEFAULT_NUM_DECKS; // Default to Constants.DEFAULT_NUM_DECKS decks
        }
    }


    // --- Utility to clear all game data ---
    public static clearAllGameData(): void {
        try {
            this.storage.removeKeys([
                this.KEY_STATE,
                this.KEY_BET,
                this.KEY_RESULT,
                this.KEY_PLAYER_HANDS,
                this.KEY_PLAYER_HAND_LEGACY,
                this.KEY_ACTIVE_PLAYER_HAND_INDEX,
                this.KEY_DEALER_HAND,
                this.KEY_FUNDS,
                this.KEY_QUALITY,
                this.KEY_UI_SCALE,
                this.KEY_INSURANCE_OFFER_OPEN,
                this.KEY_INSURANCE_OFFER_RESOLVED,
                this.KEY_INSURANCE_TAKEN,
                this.KEY_INSURANCE_BET,
                this.KEY_NUM_DECKS
            ]);
            Logger.debug("Cleared all saved game data.");
        } catch (error) {
            Logger.error("Error clearing all game data:", error);
        }
    }
}
