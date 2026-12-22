import { Rank, Suit } from "../../../../game/Card";
import {
    cardCode,
    categoryOf,
    HandCategory,
    playsTheBoard,
    PokerCard,
    RANKS_LOW_TO_HIGH,
    scoreCodes,
    scoreHand,
} from "../SevenCardEvaluator";

const SUIT_LETTERS: Record<string, Suit> = { c: Suit.Clubs, d: Suit.Diamonds, h: Suit.Hearts, s: Suit.Spades };

/** Reads cards such as "As 10d 2c". */
function cards(text: string): PokerCard[] {
    return text.split(" ").map((card) => ({ rank: card.slice(0, -1) as Rank, suit: SUIT_LETTERS[card.slice(-1)] }));
}

const DECK: PokerCard[] = RANKS_LOW_TO_HIGH.flatMap((rank) =>
    Object.values(SUIT_LETTERS).map((suit) => ({ rank, suit })),
);

function seededRandom(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
}

/** A plain reading of the rules for five cards, sharing nothing with the evaluator: category, then ranks to compare. */
function plainRank(codes: readonly number[]): number[] {
    const ranks = codes.map((code) => Math.floor(code / 4) + 2);
    const groups = [...new Set(ranks)]
        .map((rank) => ({ rank, count: ranks.filter((other) => other === rank).length }))
        .sort((a, b) => b.count - a.count || b.rank - a.rank);
    const shape = groups.map(({ count }) => count).join("");
    const order = groups.map(({ rank }) => rank);
    const isFlush = new Set(codes.map((code) => code % 4)).size === 1;
    const isWheel = order.join() === "14,5,4,3,2";
    const isStraight = shape === "11111" && (isWheel || order[0] - order[4] === 4);
    const compare = isWheel ? [5] : order;
    if (isStraight) return [isFlush ? 8 : 4, ...compare];
    if (isFlush) return [5, ...order];
    const byShape: Record<string, number> = { "41": 7, "32": 6, "311": 3, "221": 2, "2111": 1, "11111": 0 };
    return [byShape[shape], ...order];
}

function comparePlain(a: readonly number[], b: readonly number[]): number {
    const different = a.findIndex((value, index) => value !== b[index]);
    return different === -1 ? 0 : a[different] - b[different];
}

function fiveCardSubsets(codes: readonly number[]): number[][] {
    const subsets: number[][] = [];
    for (let i = 0; i < codes.length; i++) {
        for (let j = i + 1; j < codes.length; j++) {
            subsets.push(codes.filter((_, index) => index !== i && index !== j));
        }
    }
    return subsets;
}

describe("five-card hands", () => {
    it("matches the known count of every category, and of different hands, over the whole deck", () => {
        const counts = Array.from({ length: 9 }, () => 0);
        const seen = new Uint8Array(9 << 20);
        const hand = new Int32Array(5);
        for (hand[0] = 0; hand[0] < 48; hand[0]++)
            for (hand[1] = hand[0] + 1; hand[1] < 49; hand[1]++)
                for (hand[2] = hand[1] + 1; hand[2] < 50; hand[2]++)
                    for (hand[3] = hand[2] + 1; hand[3] < 51; hand[3]++)
                        for (hand[4] = hand[3] + 1; hand[4] < 52; hand[4]++) {
                            const score = scoreCodes(hand);
                            counts[categoryOf(score)]++;
                            seen[score] = 1;
                        }
        expect(counts).toEqual([1_302_540, 1_098_240, 123_552, 54_912, 10_200, 5_108, 3_744, 624, 40]);
        expect(seen.reduce((sum, flag) => sum + flag, 0)).toBe(7_462);
    });

    // Each hand beats the one after it.
    const descending: Array<[string, HandCategory]> = [
        ["As Ks Qs Js 10s", HandCategory.StraightFlush],
        ["6h 5h 4h 3h 2h", HandCategory.StraightFlush],
        ["5d 4d 3d 2d Ad", HandCategory.StraightFlush],
        ["Ac Ad Ah As 2c", HandCategory.FourOfAKind],
        ["2c 2d 2h 2s Ac", HandCategory.FourOfAKind],
        ["2c 2d 2h 2s Kc", HandCategory.FourOfAKind],
        ["Ac Ad Ah 2s 2c", HandCategory.FullHouse],
        ["Kc Kd Kh As Ac", HandCategory.FullHouse],
        ["Kc Kd Kh Qs Qc", HandCategory.FullHouse],
        ["Ah Jh 9h 5h 3h", HandCategory.Flush],
        ["Ah Jh 9h 5h 2h", HandCategory.Flush],
        ["As Kd Qh Jc 10s", HandCategory.Straight],
        ["6s 5d 4h 3c 2s", HandCategory.Straight],
        ["5s 4d 3h 2c As", HandCategory.Straight],
        ["9s 9d 9h Ac 3s", HandCategory.ThreeOfAKind],
        ["9s 9d 9h Ac 2s", HandCategory.ThreeOfAKind],
        ["As Ad 3h 3c 2s", HandCategory.TwoPair],
        ["Ks Kd Qh Qc As", HandCategory.TwoPair],
        ["Ks Kd Qh Qc Js", HandCategory.TwoPair],
        ["Ks Kd Jh Jc As", HandCategory.TwoPair],
        ["As Ad Kh 7c 5s", HandCategory.Pair],
        ["As Ad Kh 7c 4s", HandCategory.Pair],
        ["2s 2d Ah Kc Qs", HandCategory.Pair],
        ["As Kd Qh Jc 9s", HandCategory.HighCard],
        ["7s 5d 4h 3c 2s", HandCategory.HighCard],
    ];

    it("orders categories, then the ranks that make them, then every kicker", () => {
        const scores = descending.map(([text]) => scoreHand(cards(text)));
        expect(scores.map(categoryOf)).toEqual(descending.map(([, category]) => category));
        for (let i = 1; i < scores.length; i++) {
            expect(scores[i - 1]).toBeGreaterThan(scores[i]);
        }
    });

    it("treats suits as equal", () => {
        expect(scoreHand(cards("Ah Kh 9h 5h 2h"))).toBe(scoreHand(cards("As Ks 9s 5s 2s")));
        expect(scoreHand(cards("Ah Kd 9c 5s 2h"))).toBe(scoreHand(cards("Ac Ks 9h 5d 2d")));
    });
});

describe("six and seven cards", () => {
    it("agrees with a plain reading of the rules on the best five of seven", () => {
        const random = seededRandom(19);
        let previous: { score: number; plain: number[] } | null = null;
        for (let deal = 0; deal < 1_500; deal++) {
            const deck = Array.from({ length: 52 }, (_, code) => code);
            const seven = Array.from({ length: 7 }, () => deck.splice(Math.floor(random() * deck.length), 1)[0]);
            const subsets = fiveCardSubsets(seven);
            const score = scoreCodes(seven);
            const plain = subsets.map(plainRank).reduce((best, rank) => (comparePlain(rank, best) > 0 ? rank : best));

            expect(score).toBe(Math.max(...subsets.map(scoreCodes)));
            expect(categoryOf(score)).toBe(plain[0]);
            if (previous !== null) {
                expect(Math.sign(score - previous.score)).toBe(Math.sign(comparePlain(plain, previous.plain)));
            }
            previous = { score, plain };
        }
    });

    it.each([
        ["two sets of trips as a full house", "9s 9d 9h 4c 4d 4s Ah", "9s 9d 9h 4c 4d"],
        ["three pairs as the top two and the best kicker", "Ks Kd 8h 8c 5s 5d 3h", "Ks Kd 8h 8c 5s"],
        ["three pairs with a higher single card", "Ks Kd 8h 8c 5s 5d Ah", "Ks Kd 8h 8c Ah"],
        ["the top five of a seven-card flush", "Ah Jh 9h 7h 5h 3h 2h", "Ah Jh 9h 7h 5h"],
        ["the high end of a seven-card straight", "9s 8d 7h 6c 5s 4d 3h", "9s 8d 7h 6c 5s"],
        ["a six-high straight over a wheel", "As 2d 3h 4c 5s 6d Kh", "6d 5s 4c 3h 2d"],
        ["a flush over a straight", "9h 8h 7h 6c 5s 2h Kh", "Kh 9h 8h 7h 2h"],
        ["a straight flush under a higher plain flush card", "9h 8h 7h 6h 5h Ah 2c", "9h 8h 7h 6h 5h"],
        ["quads with a paired board's kicker", "7s 7d 7h 7c Ks Kd 2h", "7s 7d 7h 7c Ks"],
        ["six cards", "Qs Qd 9h 7c 5s 2d", "Qs Qd 9h 7c 5s"],
    ])("reads %s", (_what, all, best) => {
        expect(scoreHand(cards(all))).toBe(scoreHand(cards(best)));
    });

    it("does not make a straight round the ace", () => {
        expect(categoryOf(scoreHand(cards("Qs Kd Ah 2c 3s 8d 9h")))).toBe(HandCategory.HighCard);
    });

    it("knows when a player only has the board", () => {
        const royal = cards("As Ks Qs Js 10s");
        expect(playsTheBoard(cards("2c 2d"), royal)).toBe(true);
        const board = cards("Ks Kd 8h 8c 5s");
        expect(playsTheBoard(cards("4c 3d"), board)).toBe(true);
        expect(playsTheBoard(cards("Ac 3d"), board)).toBe(false);
        expect(playsTheBoard(cards("Ac 3d"), board.slice(0, 4))).toBe(false);
    });
});

describe("cards", () => {
    it("gives each of the 52 its own code", () => {
        expect(DECK.map(cardCode).sort((a, b) => a - b)).toEqual(Array.from({ length: 52 }, (_, code) => code));
    });

    it("refuses too few, too many or repeated cards", () => {
        expect(() => scoreHand(cards("As Ks Qs Js"))).toThrow(/five to seven different/);
        expect(() => scoreHand(DECK.slice(0, 8))).toThrow(/five to seven different/);
        expect(() => scoreHand(cards("As As Qs Js 10s"))).toThrow(/five to seven different/);
    });
});
