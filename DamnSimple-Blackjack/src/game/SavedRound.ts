import { Rank, Suit } from "./Card";
import { GameResult } from "./GameState";
import { isValidAmount } from "../utils/amounts";

export interface SerializedCard {
    suit: Suit;
    rank: Rank;
    faceUp: boolean;
}

export interface SerializedPlayerHandInfo {
    id: string;
    cards: SerializedCard[];
    bet: number;
    result: GameResult;
    isResolved: boolean;
    canHit: boolean;
    isBlackjack: boolean;
    isSplitAces: boolean;
    isSplitHand: boolean;
}

const SUITS: readonly unknown[] = Object.values(Suit);
const RANKS: readonly unknown[] = Object.values(Rank);

/** Thrown inside this module when a saved value cannot be trusted; callers only see `null`. */
class CorruptSaveError extends Error {}

function requireValid(condition: boolean, field: string): asserts condition {
    if (!condition) {
        throw new CorruptSaveError(`Invalid saved ${field}.`);
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export const isGameResult = (value: unknown): value is GameResult =>
    typeof value === "number" && GameResult[value] !== undefined;

/** A flag an older version did not write takes its default. A flag that is present must be a boolean. */
function readFlag(hand: Record<string, unknown>, name: string, defaultValue: boolean): boolean {
    const value = hand[name] ?? defaultValue;
    requireValid(typeof value === "boolean", name);
    return value;
}

function readCard(value: unknown): SerializedCard {
    requireValid(isRecord(value), "card");
    const { suit, rank, faceUp } = value;
    requireValid(SUITS.includes(suit) && RANKS.includes(rank) && typeof faceUp === "boolean", "card");
    return { suit: suit as Suit, rank: rank as Rank, faceUp };
}

function readCards(value: unknown): SerializedCard[] {
    requireValid(Array.isArray(value), "card list");
    return value.map((card) => readCard(card));
}

function readPlayerHand(value: unknown, index: number): SerializedPlayerHandInfo {
    requireValid(isRecord(value), "hand");
    const { id, bet, result } = value;
    requireValid(isValidAmount(bet), "hand bet");
    requireValid(isGameResult(result), "hand result");
    return {
        id: typeof id === "string" && id !== "" ? id : `hand-${index}`,
        cards: readCards(value.cards),
        bet,
        result,
        isResolved: readFlag(value, "isResolved", false),
        canHit: readFlag(value, "canHit", true),
        isBlackjack: readFlag(value, "isBlackjack", false),
        isSplitAces: readFlag(value, "isSplitAces", false),
        isSplitHand: readFlag(value, "isSplitHand", false),
    };
}

function parse<T>(read: () => T): T | null {
    try {
        return read();
    } catch (error) {
        if (error instanceof CorruptSaveError) {
            return null;
        }
        throw error;
    }
}

/** Reads a saved list of cards, or returns null when any card is not a real one. */
export function parseSavedCards(value: unknown): SerializedCard[] | null {
    return parse(() => readCards(value));
}

/** Reads the saved player hands with defaults for fields older saves lack, or returns null when any is corrupt. */
export function parseSavedPlayerHands(value: unknown): SerializedPlayerHandInfo[] | null {
    return parse(() => {
        requireValid(Array.isArray(value), "hand list");
        return value.map((hand, index) => readPlayerHand(hand, index));
    });
}
