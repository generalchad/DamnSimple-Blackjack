// src/game/playerfunds-ts
// Use centralized constants
import { GameStorage } from "./GameStorage";
import { Constants } from "../Constants";
import { isValidAmount } from "../utils/amounts";
import { Logger } from "../utils/Logger";

export interface FundsStorage {
    loadFunds(defaultFunds: number): number;
    saveFunds(funds: number): void;
}

/**
 * PlayerFunds class manages the player's funds in the game.
 * It allows adding, deducting, and resetting funds,
 * as well as saving and loading funds from persistent storage.
 */
export class PlayerFunds {
    private funds: number;
    private storage: FundsStorage;
    private defaultFunds: number;

    /**
     * Initializes PlayerFunds with default funds.
     * Loads funds from GameStorage or uses a default value.
     */

    constructor(storage: FundsStorage = GameStorage, defaultFunds: number = Constants.DEFAULT_FUNDS) {
        this.storage = storage;
        this.defaultFunds = defaultFunds;
        const savedFunds = this.storage.loadFunds(this.defaultFunds);
        this.funds = isValidAmount(savedFunds) ? savedFunds : this.defaultFunds;
        Logger.debug("PlayerFunds Initialized. Funds:", this.funds);
    }

    /**
     * Gets the current amount of funds.
     * @returns The current funds.
     */
    public getFunds(): number {
        return this.funds;
    }

    /**
     * Directly sets the player's funds. Use with caution (e.g., for debug or loading).
     * Saves the new amount.
     */
    public setFunds(amount: number): void {
        if (!isValidAmount(amount)) {
            Logger.error(`Cannot set funds to ${amount}.`);
            return;
        }
        this.funds = amount;
        this.saveFunds();
    }

    /**
     * Adds funds to the player's total.
     * @param amount The amount to add. Logs a warning and does nothing unless it is finite and non-negative.
     */
    public addFunds(amount: number): void {
        if (!isValidAmount(amount)) {
            Logger.warn(`Cannot add ${amount}. Use deductFunds to take funds away.`);
            return;
        }
        this.funds += amount;
        this.saveFunds();
        Logger.debug(`Added ${amount} funds. New total: ${this.funds}`);
    }

    /**
     * Deducts funds from the player's total.
     * @param amount The amount to deduct. Should be non-negative and not exceed current funds.
     * @returns True if deduction was successful, false otherwise.
     */
    public deductFunds(amount: number): boolean {
        if (!isValidAmount(amount)) {
            Logger.warn(`Cannot deduct ${amount}. Use addFunds to give funds back.`);
            return false;
        }
        if (amount > this.funds) {
            Logger.warn(`Cannot deduct ${amount}. Insufficient funds: ${this.funds}`);
            return false; // Indicate failure
        }
        this.funds -= amount;
        this.saveFunds();
        Logger.debug(`Deducted ${amount} funds. New total: ${this.funds}`);
        return true; // Indicate success
    }

    /**
     * Resets the player's funds to a default value.
     * This is useful for starting a new game or resetting the game state.
     */
    public resetFunds(): void {
        Logger.debug(`Resetting funds from ${this.funds} to ${this.defaultFunds}`);
        this.funds = this.defaultFunds;
        this.saveFunds();
    }

    /**
     * Saves the current funds to persistent storage.
     * This is called after any change to the funds.
     */
    private saveFunds(): void {
        this.storage.saveFunds(this.funds);
    }
}
