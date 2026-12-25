import { Rank, Suit } from "../../../game/Card";

/** A card as it is saved and sent: its rank, then its suit's first letter, such as "10h". */
export type CardCode = string;

const SUITS: Readonly<Record<string, Suit>> = { h: Suit.Hearts, d: Suit.Diamonds, c: Suit.Clubs, s: Suit.Spades };
const RANKS: ReadonlySet<string> = new Set(Object.values(Rank));

/** Every card of one pack. */
export const PACK: readonly CardCode[] = Object.keys(SUITS).flatMap((suit) =>
    Object.values(Rank).map((rank) => `${rank}${suit}`),
);

export function readCard(code: CardCode): { rank: Rank; suit: Suit } {
    const rank = code.slice(0, -1);
    const suit = SUITS[code.slice(-1)];
    if (!RANKS.has(rank) || suit === undefined) {
        throw new RangeError(`"${code}" is not a card.`);
    }
    return { rank: rank as Rank, suit };
}
