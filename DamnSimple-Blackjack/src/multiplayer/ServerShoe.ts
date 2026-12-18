import { Rank, Suit } from "../game/Card";
import { Constants } from "../Constants";

/** Returns a random integer in [0, maxExclusive). */
export type RandomIntFn = (maxExclusive: number) => number;

export interface SerializedCard {
    suit: Suit;
    rank: Rank;
}

export interface SerializedShoe {
    numDecks: number;
    /** Remaining cards in draw order: the first entry is dealt next. */
    cards: SerializedCard[];
    reshuffleCount: number;
}

const MIN_ROUND_CAPACITY = 78;
const CARDS_RESERVED_PER_BETTOR = 10;

/** Comparator for a serialized card's identity. */
function isSameCard(left: SerializedCard, right: SerializedCard): boolean {
    return left.suit === right.suit && left.rank === right.rank;
}

/**
 * A shoe owned by the game service. It shuffles only with an injected RNG, checks round capacity
 * before dealing, and refuses to reshuffle during a round while any card remains.
 */
export class ServerShoe {
    private cards: SerializedCard[];
    private readonly numDecks: number;
    private readonly randomInt: RandomIntFn;
    private reshuffleCount: number;

    /**
     * Creates a shoe. Without `initialCards` it builds and shuffles a fresh shoe; with them it
     * keeps exactly those cards in draw order.
     */
    constructor(options: { numDecks?: number; randomInt: RandomIntFn; initialCards?: SerializedCard[] }) {
        this.numDecks = options.numDecks ?? Constants.DEFAULT_NUM_DECKS;
        this.randomInt = options.randomInt;
        this.reshuffleCount = 0;
        if (options.initialCards !== undefined) {
            this.cards = [...options.initialCards].reverse().map((card) => ({ suit: card.suit, rank: card.rank }));
        } else {
            this.cards = this.buildFreshShoe();
            this.shuffle(this.cards);
        }
    }

    /**
     * Builds a shoe for deterministic tests. The first draw returns `drawsInDealOrder[0]`.
     */
    public static fromFixedDraws(
        drawsInDealOrder: readonly SerializedCard[],
        randomInt: RandomIntFn = () => 0,
        numDecks: number = Constants.DEFAULT_NUM_DECKS,
    ): ServerShoe {
        return new ServerShoe({
            numDecks,
            randomInt,
            initialCards: drawsInDealOrder.map((card) => ({ suit: card.suit, rank: card.rank })),
        });
    }

    /**
     * Ensures the shoe can cover a round for the given number of bettors. Returns true when a
     * fresh shoe replaced the current one.
     */
    public ensureCapacityForRound(activeBettors: number): boolean {
        const requiredCards = Math.max(MIN_ROUND_CAPACITY, activeBettors * CARDS_RESERVED_PER_BETTOR);
        if (this.cards.length >= requiredCards) {
            return false;
        }
        this.cards = this.buildFreshShoe();
        this.shuffle(this.cards);
        this.reshuffleCount++;
        return true;
    }

    /**
     * Draws the next card. If the shoe is empty mid-round, refills it without duplicating cards
     * already in play.
     */
    public draw(cardsInPlay: readonly SerializedCard[]): SerializedCard {
        if (this.cards.length === 0) {
            this.emergencyRefill(cardsInPlay);
        }
        const card = this.cards.pop();
        if (card === undefined) {
            throw new Error("ServerShoe has no cards to draw");
        }
        return { suit: card.suit, rank: card.rank };
    }

    public getRemainingCount(): number {
        return this.cards.length;
    }

    public getReshuffleCount(): number {
        return this.reshuffleCount;
    }

    public serialize(): SerializedShoe {
        return {
            numDecks: this.numDecks,
            cards: [...this.cards].reverse().map((card) => ({ suit: card.suit, rank: card.rank })),
            reshuffleCount: this.reshuffleCount,
        };
    }

    public static deserialize(data: SerializedShoe, randomInt: RandomIntFn): ServerShoe {
        const shoe = new ServerShoe({
            numDecks: data.numDecks,
            randomInt,
            initialCards: data.cards,
        });
        shoe.reshuffleCount = data.reshuffleCount;
        return shoe;
    }

    private buildFreshShoe(): SerializedCard[] {
        const cards: SerializedCard[] = [];
        for (let deck = 0; deck < this.numDecks; deck++) {
            for (const suit of Object.values(Suit)) {
                for (const rank of Object.values(Rank)) {
                    cards.push({ suit: suit as Suit, rank: rank as Rank });
                }
            }
        }
        return cards;
    }

    private shuffle(cards: SerializedCard[]): void {
        for (let i = cards.length - 1; i > 0; i--) {
            const j = this.randomInt(i + 1);
            [cards[i], cards[j]] = [cards[j], cards[i]];
        }
    }

    private emergencyRefill(cardsInPlay: readonly SerializedCard[]): void {
        const remainingInPlay = cardsInPlay.map((card) => ({ suit: card.suit, rank: card.rank }));
        this.cards = this.buildFreshShoe().filter((card) => {
            const index = remainingInPlay.findIndex((played) => isSameCard(played, card));
            if (index === -1) {
                return true;
            }
            remainingInPlay.splice(index, 1);
            return false;
        });
        this.shuffle(this.cards);
        this.reshuffleCount++;
    }
}
