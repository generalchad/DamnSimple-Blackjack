import { isRecord } from "../../utils/isRecord";
import { isValidAmount } from "../../utils/amounts";
import { Logger } from "../../utils/Logger";
import { assertCents, centsToChips, CENTS_PER_CHIP } from "../Money";
import { KeyValueStorage, StorageBackend } from "./KeyValueStorage";

/**
 * The solo wallet every casino game shares, plus one saved round per game.
 *
 * The balance stays under the key Blackjack has always used, written in chips, and is only
 * turned into cents on the way in and out. A second copy in cents could disagree with the first
 * after a player opened an older version, and their money would seem to jump.
 */
export class CasinoWalletStorage {
    private static readonly KEY_FUNDS = "funds";

    private readonly wallet: KeyValueStorage;
    private readonly rounds: KeyValueStorage;

    public constructor(backendProvider?: () => StorageBackend | undefined) {
        this.wallet = new KeyValueStorage("damnSimpleBlackjack_", backendProvider);
        this.rounds = new KeyValueStorage("dsCasino_round_", backendProvider);
    }

    /** The saved balance, or `defaultCents` when there is none or it cannot be read. */
    public loadCents(defaultCents: number): number {
        try {
            const chips = this.wallet.getNumber(CasinoWalletStorage.KEY_FUNDS);
            return isValidAmount(chips)
                ? Math.min(Math.round(chips * CENTS_PER_CHIP), Number.MAX_SAFE_INTEGER)
                : defaultCents;
        } catch (error) {
            Logger.error("Error loading funds:", error);
            return defaultCents;
        }
    }

    public saveCents(cents: number): void {
        try {
            assertCents(cents);
            this.wallet.setNumber(CasinoWalletStorage.KEY_FUNDS, centsToChips(cents));
        } catch (error) {
            Logger.error("Error saving funds:", error);
        }
    }

    public clearBalance(): void {
        this.wallet.remove(CasinoWalletStorage.KEY_FUNDS);
    }

    /** The round a game saved, or null. Saves can be old or edited, so the game must check it. */
    public loadRound(gameId: string): unknown {
        try {
            return this.rounds.getJSON<unknown>(gameId);
        } catch (error) {
            Logger.error(`Error loading the ${gameId} round:`, error);
            return null;
        }
    }

    /** The rules that the player last chose for a game, or null for the standard ones. They too need checking. */
    public loadRules(gameId: string): unknown {
        const round = this.loadRound(gameId);
        return isRecord(round) ? (round.rules ?? null) : null;
    }

    public saveRound(gameId: string, round: unknown): void {
        try {
            this.rounds.setJSON(gameId, round);
        } catch (error) {
            Logger.error(`Error saving the ${gameId} round:`, error);
        }
    }

    public clearRound(gameId: string): void {
        try {
            this.rounds.remove(gameId);
        } catch (error) {
            Logger.error(`Error clearing the ${gameId} round:`, error);
        }
    }
}
