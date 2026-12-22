import { Rank, Suit } from "../../../game/Card";

export interface PokerCard {
    readonly suit: Suit;
    readonly rank: Rank;
}

export enum HandCategory {
    HighCard,
    Pair,
    TwoPair,
    ThreeOfAKind,
    Straight,
    Flush,
    FullHouse,
    FourOfAKind,
    StraightFlush,
}

/** Ranks from low to high. A rank's place here is its bit in every rank mask below. */
export const RANKS_LOW_TO_HIGH: readonly Rank[] = [
    Rank.Two,
    Rank.Three,
    Rank.Four,
    Rank.Five,
    Rank.Six,
    Rank.Seven,
    Rank.Eight,
    Rank.Nine,
    Rank.Ten,
    Rank.Jack,
    Rank.Queen,
    Rank.King,
    Rank.Ace,
];
const SUITS: readonly Suit[] = [Suit.Clubs, Suit.Diamonds, Suit.Hearts, Suit.Spades];

const CARDS_IN_HAND = 5;
const MAX_CARDS = 7;
const RANK_BITS = 4;
const CATEGORY_SHIFT = CARDS_IN_HAND * RANK_BITS;
const ACE_BIT = 12;
/** A straight to the five, counted with the ace below the two. */
const FIVE_IN_A_ROW = 0b11111;

/** Looked up once: scoring a hand needs it up to ten times. */
const { clz32 } = Math;
/** Reused by every call, so scoring a hand allocates nothing. */
const suitMasks = new Int32Array(SUITS.length);
const suitCounts = new Int32Array(SUITS.length);

/** A card as a number from 0 to 51: four per rank, from the twos up. */
export function cardCode({ rank, suit }: PokerCard): number {
    return RANKS_LOW_TO_HIGH.indexOf(rank) * SUITS.length + SUITS.indexOf(suit);
}

/** The best five-card hand in five to seven cards, as a number. A better hand scores higher and a tie scores equal. */
export function scoreHand(cards: readonly PokerCard[]): number {
    const codes = cards.map(cardCode);
    if (codes.length < CARDS_IN_HAND || codes.length > MAX_CARDS || new Set(codes).size !== codes.length) {
        throw new RangeError(`Expected five to seven different cards, received ${codes.length}.`);
    }
    return scoreCodes(codes);
}

export function categoryOf(score: number): HandCategory {
    return score >> CATEGORY_SHIFT;
}

/** Whether a player's own cards add nothing, so they can at best share the pot. */
export function playsTheBoard(holeCards: readonly PokerCard[], board: readonly PokerCard[]): boolean {
    return board.length === CARDS_IN_HAND && scoreHand([...holeCards, ...board]) === scoreHand(board);
}

/** {@link scoreHand} for card codes, without its checks. For simulations and bots that score many hands. */
export function scoreCodes(codes: ArrayLike<number>): number {
    // Each mask holds the ranks seen at least that many times.
    let once = 0;
    let twice = 0;
    let thrice = 0;
    let fourTimes = 0;
    let flushSuit = -1;
    suitMasks.fill(0);
    suitCounts.fill(0);
    for (let i = 0; i < codes.length; i++) {
        const bit = 1 << (codes[i] >> 2);
        fourTimes |= thrice & bit;
        thrice |= twice & bit;
        twice |= once & bit;
        once |= bit;
        const suit = codes[i] & 3;
        suitMasks[suit] |= bit;
        if (++suitCounts[suit] === CARDS_IN_HAND) {
            flushSuit = suit;
        }
    }

    const flush = flushSuit === -1 ? 0 : suitMasks[flushSuit];
    const straightFlush = straightTop(flush);
    if (straightFlush !== 0) {
        return score(HandCategory.StraightFlush, straightFlush, 1, 0, 0);
    }
    if (fourTimes !== 0) {
        return score(HandCategory.FourOfAKind, fourTimes, 1, once & ~fourTimes, 1);
    }
    const trips = highestBit(thrice);
    const pairUnderTrips = twice & ~trips;
    if (trips !== 0 && pairUnderTrips !== 0) {
        return score(HandCategory.FullHouse, trips, 1, pairUnderTrips, 1);
    }
    if (flush !== 0) {
        return score(HandCategory.Flush, flush, 5, 0, 0);
    }
    const straight = straightTop(once);
    if (straight !== 0) {
        return score(HandCategory.Straight, straight, 1, 0, 0);
    }
    if (trips !== 0) {
        return score(HandCategory.ThreeOfAKind, trips, 1, once & ~trips, 2);
    }
    if (twice === 0) {
        return score(HandCategory.HighCard, once, 5, 0, 0);
    }
    const topPair = highestBit(twice);
    const secondPair = highestBit(twice & ~topPair);
    return secondPair === 0
        ? score(HandCategory.Pair, topPair, 1, once & ~topPair, 3)
        : score(HandCategory.TwoPair, topPair | secondPair, 2, once & ~topPair & ~secondPair, 1);
}

/** Packs a category, the ranks that make it, and its kickers, so that plain numbers compare in poker order. */
function score(category: HandCategory, made: number, madeCount: number, kickers: number, kickerCount: number): number {
    let packed: number = category;
    let ranks = made;
    let left = madeCount;
    for (let place = 0; place < CARDS_IN_HAND; place++) {
        if (place === madeCount) {
            ranks = kickers;
            left = kickerCount;
        }
        packed <<= RANK_BITS;
        if (left > 0) {
            const top = highestBit(ranks);
            packed |= 31 - clz32(top);
            ranks &= ~top;
            left--;
        }
    }
    return packed;
}

function highestBit(mask: number): number {
    return mask === 0 ? 0 : 1 << (31 - clz32(mask));
}

/** The bit of the highest rank that ends five in a row, or 0. An ace also counts below the two. */
function straightTop(mask: number): number {
    const withLowAce = (mask << 1) | ((mask >> ACE_BIT) & 1);
    for (let lowest = ACE_BIT + 1 - (CARDS_IN_HAND - 1); lowest >= 0; lowest--) {
        if (((withLowAce >> lowest) & FIVE_IN_A_ROW) === FIVE_IN_A_ROW) {
            return 1 << (lowest + CARDS_IN_HAND - 2);
        }
    }
    return 0;
}
