// src/game/GameStorage.ts
import { Card } from "./Card";
import { GameState, GameResult } from "./GameState";
import {
    QualityLevel,
    DEFAULT_QUALITY_LEVEL,
    QualitySettings,
    UIScaleLevel,
    DEFAULT_MOUSE_SPEED_LEVEL,
    MouseSpeedLevel,
    MouseSpeedSettings,
    UIScaleSettings,
    DEFAULT_UI_SCALE_LEVEL,
    Constants,
} from "../Constants";
import { PlayerHandInfo } from "./BlackjackGame";
import {
    isGameResult,
    parseSavedCards,
    parseSavedPlayerHands,
    SerializedCard,
    SerializedPlayerHandInfo,
} from "./SavedRound";
import { CENTS_PER_CHIP, centsToChips } from "../core/Money";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import { KeyValueStorage } from "../core/storage/KeyValueStorage";
import { isValidAmount } from "../utils/amounts";
import { Logger } from "../utils/Logger";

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
    private static readonly wallet = new CasinoWalletStorage();

    private static readonly KEY_STATE = "gameState";
    private static readonly KEY_PLAYER_HANDS = "playerHands";
    private static readonly KEY_PLAYER_HAND_LEGACY = "playerHand";
    private static readonly KEY_ACTIVE_PLAYER_HAND_INDEX = "activePlayerHandIndex";
    private static readonly KEY_DEALER_HAND = "dealerHand";
    private static readonly KEY_BET = "currentBet";
    private static readonly KEY_RESULT = "gameResult";
    private static readonly KEY_QUALITY = "qualityLevel";
    private static readonly KEY_UI_SCALE = "uiScaleLevel";
    private static readonly KEY_MOUSE_SPEED = "mouseSpeedLevel";
    private static readonly KEY_CHARACTER = "character";
    private static readonly KEY_INSURANCE_OFFER_OPEN = "insuranceOfferOpen";
    private static readonly KEY_INSURANCE_OFFER_RESOLVED = "insuranceOfferResolved";
    private static readonly KEY_INSURANCE_TAKEN = "insuranceTaken";
    private static readonly KEY_INSURANCE_BET = "insuranceBet";
    private static readonly KEY_NUM_DECKS = "numDecks";

    private static readonly ROUND_KEYS = [
        GameStorage.KEY_STATE,
        GameStorage.KEY_BET,
        GameStorage.KEY_RESULT,
        GameStorage.KEY_PLAYER_HANDS,
        GameStorage.KEY_PLAYER_HAND_LEGACY,
        GameStorage.KEY_ACTIVE_PLAYER_HAND_INDEX,
        GameStorage.KEY_DEALER_HAND,
        GameStorage.KEY_INSURANCE_OFFER_OPEN,
        GameStorage.KEY_INSURANCE_OFFER_RESOLVED,
        GameStorage.KEY_INSURANCE_TAKEN,
        GameStorage.KEY_INSURANCE_BET,
    ];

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
        insuranceOfferOpen?: boolean,
    ): void {
        try {
            this.storage.setNumber(this.KEY_STATE, gameState);
            this.storage.setNumber(this.KEY_BET, currentBet);
            this.storage.setNumber(this.KEY_RESULT, gameResult);
            this.storage.setNumber(this.KEY_ACTIVE_PLAYER_HAND_INDEX, activePlayerHandIndex);

            if (gameState !== GameState.Initial) {
                const serializedPlayerHands: SerializedPlayerHandInfo[] = playerHands.map((handInfo) => ({
                    id: handInfo.id,
                    cards: handInfo.cards.map((card) => ({
                        suit: card.getSuit(),
                        rank: card.getRank(),
                        faceUp: card.isFaceUp(),
                    })),
                    bet: handInfo.bet,
                    result: handInfo.result,
                    isResolved: handInfo.isResolved,
                    canHit: handInfo.canHit,
                    isBlackjack: handInfo.isBlackjack,
                    isSplitAces: handInfo.isSplitAces,
                    isSplitHand: Boolean(handInfo.isSplitHand),
                }));
                this.storage.setJSON(this.KEY_PLAYER_HANDS, serializedPlayerHands);

                const dealerHandData: SerializedCard[] = dealerHand.map((card) => ({
                    suit: card.getSuit(),
                    rank: card.getRank(),
                    faceUp: card.isFaceUp(),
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
                    this.KEY_INSURANCE_BET,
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
                this.KEY_INSURANCE_BET,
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
            gameState: null,
            currentBet: null,
            gameResult: null,
            playerHands: null,
            activePlayerHandIndex: 0,
            dealerHand: null,
            insuranceOfferOpen: false,
            insuranceOfferResolved: false,
            insuranceBetAmount: 0,
            insuranceTakenThisRound: false,
            insuranceBetPlaced: 0,
        };

        try {
            const savedState = this.storage.getString(this.KEY_STATE);
            if (!savedState) return emptyState;

            const rejectRound = (reason: string): LoadedGameState => {
                Logger.error(`Discarding the saved round: ${reason}.`);
                this.clearRoundData();
                return emptyState;
            };

            const gameState = this.storage.getNumber(this.KEY_STATE);
            if (gameState === null || GameState[gameState] === undefined) {
                return rejectRound(`invalid state ${savedState}`);
            }

            if (gameState === GameState.Initial) {
                return {
                    gameState: GameState.Initial,
                    currentBet: null,
                    gameResult: null,
                    playerHands: null,
                    activePlayerHandIndex: 0,
                    dealerHand: null,
                    insuranceOfferOpen: false,
                    insuranceOfferResolved: false,
                    insuranceBetAmount: 0,
                    insuranceTakenThisRound: false,
                    insuranceBetPlaced: 0,
                };
            }

            const currentBet = this.storage.getNumber(this.KEY_BET);
            if (!isValidAmount(currentBet)) {
                return rejectRound("invalid bet");
            }

            const gameResult = this.storage.getNumber(this.KEY_RESULT);
            if (!isGameResult(gameResult)) {
                return rejectRound("invalid result");
            }

            // Saves from before splits existed hold one bare list of cards under the legacy key.
            const hasPlayerHands = this.storage.getString(this.KEY_PLAYER_HANDS) !== null;
            const playerHands = hasPlayerHands
                ? parseSavedPlayerHands(this.storage.getJSON(this.KEY_PLAYER_HANDS))
                : null;
            const playerHandLegacy = hasPlayerHands
                ? null
                : parseSavedCards(this.storage.getJSON(this.KEY_PLAYER_HAND_LEGACY));
            const dealerHand = parseSavedCards(this.storage.getJSON(this.KEY_DEALER_HAND));
            if ((!playerHands && !playerHandLegacy) || !dealerHand) {
                return rejectRound("missing or invalid hands");
            }

            const needsActiveHand = gameState === GameState.PlayerTurn || gameState === GameState.DealerTurn;
            if (needsActiveHand && playerHands?.length === 0) {
                return rejectRound("a turn with no hand to play");
            }

            // Resuming skips hands that are already resolved, so the first hand is a safe place to restart from.
            const savedIndex = this.storage.getNumber(this.KEY_ACTIVE_PLAYER_HAND_INDEX);
            const activePlayerHandIndex = playerHands?.[savedIndex ?? 0] ? (savedIndex ?? 0) : 0;

            // Load insurance state (preferring new offer-resolved key, falling back to legacy insuranceTaken)
            const savedOfferResolved = this.storage.getBoolean(this.KEY_INSURANCE_OFFER_RESOLVED);
            const legacyInsuranceTaken = this.storage.getBoolean(this.KEY_INSURANCE_TAKEN);
            const insuranceOfferResolved = savedOfferResolved ?? legacyInsuranceTaken ?? false;
            const insuranceOfferOpen = this.storage.getBoolean(this.KEY_INSURANCE_OFFER_OPEN) ?? false;

            const savedInsuranceBet = this.storage.getNumber(this.KEY_INSURANCE_BET);
            const insuranceBetAmount = isValidAmount(savedInsuranceBet) ? savedInsuranceBet : 0;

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
                numDecks,
            };
        } catch (error) {
            Logger.error("Error loading game state:", error);
            this.clearRoundData();
            return emptyState;
        }
    }

    // --- Funds Save/Load ---
    public static saveFunds(funds: number): void {
        this.wallet.saveCents(Math.round(funds * CENTS_PER_CHIP));
    }

    public static loadFunds(defaultFunds: number): number {
        return centsToChips(this.wallet.loadCents(Math.round(defaultFunds * CENTS_PER_CHIP)));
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

    // --- Mouse Speed Save/Load ---
    public static saveMouseSpeedLevel(level: MouseSpeedLevel): void {
        try {
            this.storage.setString(this.KEY_MOUSE_SPEED, level);
        } catch (error) {
            Logger.error("Error saving mouse speed level:", error);
        }
    }

    public static loadMouseSpeedLevel(): MouseSpeedLevel {
        try {
            const storedLevel = this.storage.getString(this.KEY_MOUSE_SPEED) as MouseSpeedLevel;
            if (storedLevel && MouseSpeedSettings[storedLevel]) {
                return storedLevel;
            }
            return DEFAULT_MOUSE_SPEED_LEVEL;
        } catch (error) {
            Logger.error("Error loading mouse speed level:", error);
            return DEFAULT_MOUSE_SPEED_LEVEL;
        }
    }

    // --- Character Save/Load ---
    public static saveCharacter(character: string): void {
        try {
            this.storage.setString(this.KEY_CHARACTER, character);
        } catch (error) {
            Logger.error("Error saving character:", error);
        }
    }

    /** Null for somebody who has not been one yet. */
    public static loadCharacter(): string | null {
        try {
            return this.storage.getString(this.KEY_CHARACTER);
        } catch (error) {
            Logger.error("Error loading character:", error);
            return null;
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

    /** Clears the saved round and keeps funds and settings. */
    public static clearRoundData(): void {
        try {
            this.storage.removeKeys(this.ROUND_KEYS);
            Logger.debug("Cleared saved round data.");
        } catch (error) {
            Logger.error("Error clearing round data:", error);
        }
    }

    public static clearAllGameData(): void {
        try {
            this.storage.removeKeys([
                ...this.ROUND_KEYS,
                this.KEY_QUALITY,
                this.KEY_UI_SCALE,
                this.KEY_MOUSE_SPEED,
                this.KEY_CHARACTER,
                this.KEY_NUM_DECKS,
            ]);
            this.wallet.clearBalance();
            Logger.debug("Cleared all saved game data.");
        } catch (error) {
            Logger.error("Error clearing all game data:", error);
        }
    }
}
