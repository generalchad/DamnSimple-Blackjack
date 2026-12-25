import { Rank } from "../../../game/Card";
import { CardCode, readCard } from "./CardCodes";

export type Side = "player" | "banker";
export type Winner = Side | "tie";

/** One round of cards, called a coup: the two hands in the order they were dealt. */
export interface Coup {
    readonly player: readonly CardCode[];
    readonly banker: readonly CardCode[];
}

/** The most cards one coup takes. */
export const MOST_CARDS = 6;
/** Two cards that make this much or more end the coup at once. */
const NATURAL = 8;
/** For each total Banker can have, what Player's third card may count for Banker to draw too. */
const BANKER_DRAWS_AGAINST = [
    "0123456789",
    "0123456789",
    "0123456789",
    "012345679",
    "234567",
    "4567",
    "67",
    "",
    "",
    "",
];
const TENS: ReadonlySet<Rank> = new Set([Rank.Ten, Rank.Jack, Rank.Queen, Rank.King]);

/** What a card counts for: an Ace 1, tens and picture cards nothing. */
export function pointsOf(code: CardCode): number {
    const { rank } = readCard(code);
    if (rank === Rank.Ace) {
        return 1;
    }
    return TENS.has(rank) ? 0 : Number(rank);
}

/** A hand's total. Only the last digit counts. */
export function totalOf(cards: readonly CardCode[]): number {
    return cards.reduce((sum, card) => sum + pointsOf(card), 0) % 10;
}

/** Whether Banker takes a third card, given what Player's third card counted, or null if Player stood. */
export function bankerDraws(bankerTotal: number, playerThird: number | null): boolean {
    if (playerThird === null) {
        return bankerTotal <= 5;
    }
    return BANKER_DRAWS_AGAINST[bankerTotal].includes(String(playerThird));
}

/** Deals a coup by the fixed drawing rules. Nobody chooses anything. */
export function dealCoup(draw: () => CardCode): Coup {
    const [player1, banker1, player2, banker2] = [draw(), draw(), draw(), draw()];
    const player = [player1, player2];
    const banker = [banker1, banker2];
    if (totalOf(player) >= NATURAL || totalOf(banker) >= NATURAL) {
        return { player, banker };
    }
    const bankerTotal = totalOf(banker);
    let playerThird: number | null = null;
    if (totalOf(player) <= 5) {
        const card = draw();
        player.push(card);
        playerThird = pointsOf(card);
    }
    if (bankerDraws(bankerTotal, playerThird)) {
        banker.push(draw());
    }
    return { player, banker };
}

export function winnerOf({ player, banker }: Coup): Winner {
    const lead = totalOf(player) - totalOf(banker);
    return lead === 0 ? "tie" : lead > 0 ? "player" : "banker";
}

/** A coup's cards in the order they left the shoe. */
export function dealOrder({ player, banker }: Coup): { side: Side; card: CardCode }[] {
    const of = (side: Side, cards: readonly CardCode[]) => cards.map((card) => ({ side, card }));
    return [
        ...of("player", player.slice(0, 1)),
        ...of("banker", banker.slice(0, 1)),
        ...of("player", player.slice(1, 2)),
        ...of("banker", banker.slice(1, 2)),
        ...of("player", player.slice(2)),
        ...of("banker", banker.slice(2)),
    ];
}
