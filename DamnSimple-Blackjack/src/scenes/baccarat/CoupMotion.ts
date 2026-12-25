/** When one card moves, in seconds from the start of the coup. */
interface CardTimes {
    readonly leaves: number;
    readonly turns: number;
}

/** Where a card is at one moment. Each runs from 0 to 1. */
export interface CardProgress {
    readonly dealt: number;
    readonly turned: number;
}

const FLIGHT = 0.55;
const TURN = 0.4;
const BETWEEN_CARDS = 0.32;
const BETWEEN_TURNS = 0.55;
/** How long the table waits before a third card. */
const SUSPENSE = 0.7;
const BEFORE_RESULT = 0.45;
/** Each hand's first two cards come out one at a time, and then Player's are turned before Banker's. */
const OPENING_TURNS = [0, 2, 1, 3];

/** Plans a coup of four to six cards, given in the order they are dealt. */
export function planCoup(cardCount: number): { readonly cards: readonly CardTimes[]; readonly duration: number } {
    const firstTurn = 3 * BETWEEN_CARDS + FLIGHT + 0.25;
    const cards: CardTimes[] = OPENING_TURNS.map((turn, card) => ({
        leaves: card * BETWEEN_CARDS,
        turns: firstTurn + turn * BETWEEN_TURNS,
    }));
    let settled = firstTurn + 3 * BETWEEN_TURNS + TURN;
    while (cards.length < cardCount) {
        const leaves = settled + SUSPENSE;
        const turns = leaves + FLIGHT + 0.15;
        cards.push({ leaves, turns });
        settled = turns + TURN;
    }
    return { cards, duration: settled + BEFORE_RESULT };
}

export function progressAt({ leaves, turns }: CardTimes, seconds: number): CardProgress {
    const share = (from: number, length: number): number => Math.min(1, Math.max(0, (seconds - from) / length));
    return { dealt: share(leaves, FLIGHT), turned: share(turns, TURN) };
}
