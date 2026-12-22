import { assertCents, splitCents } from "../../../core/Money";

/** What one player has put in over a whole hand. */
export interface Contribution {
    readonly seat: number;
    readonly cents: number;
    readonly folded: boolean;
}

export interface Pot {
    readonly cents: number;
    /** The seats that can win it, in seat order. */
    readonly eligibleSeats: readonly number[];
}

export interface Pots {
    /** The main pot first, then each side pot. */
    readonly pots: readonly Pot[];
    /** The part of the biggest bet that nobody matched, which goes back to the player who made it. */
    readonly uncalled: { readonly seat: number; readonly cents: number } | null;
}

/** Divides everything bet in a hand into a main pot and a side pot for each shorter all-in. */
export function buildPots(contributions: readonly Contribution[]): Pots {
    contributions.forEach(({ cents }) => assertCents(cents));
    if (new Set(contributions.map(({ seat }) => seat)).size !== contributions.length) {
        throw new Error("A seat can only contribute to a pot once.");
    }
    const live = contributions.filter(({ folded }) => !folded);
    if (live.length === 0) {
        throw new Error("A pot needs at least one player who has not folded.");
    }

    const uncalled = findUncalled(contributions);
    const matched = contributions.map(({ seat, cents, folded }) => ({
        seat,
        folded,
        cents: seat === uncalled?.seat ? cents - uncalled.cents : cents,
    }));
    const levels = [...new Set(matched.filter(({ folded }) => !folded).map(({ cents }) => cents))]
        .filter((cents) => cents > 0)
        .sort((a, b) => a - b);

    const pots = levels.map((level, index): Pot => {
        const below = index === 0 ? 0 : levels[index - 1];
        // A folded player may have bet more than anyone left in. That money joins the last pot.
        const top = index === levels.length - 1 ? Number.POSITIVE_INFINITY : level;
        return {
            cents: matched.reduce((sum, { cents }) => sum + Math.min(cents, top) - Math.min(cents, below), 0),
            eligibleSeats: matched
                .filter(({ cents, folded }) => !folded && cents >= level)
                .map(({ seat }) => seat)
                .sort((a, b) => a - b),
        };
    });
    if (pots.length === 0) {
        // Everyone left in has bet nothing, so whatever the others left behind is a single pot.
        const cents = matched.reduce((sum, contribution) => sum + contribution.cents, 0);
        const eligibleSeats = live.map(({ seat }) => seat).sort((a, b) => a - b);
        return { pots: cents === 0 ? [] : [{ cents, eligibleSeats }], uncalled };
    }
    return { pots, uncalled };
}

function findUncalled(contributions: readonly Contribution[]): Pots["uncalled"] {
    const [highest, second] = [...contributions].sort((a, b) => b.cents - a.cents);
    const extra = highest.cents - (second?.cents ?? 0);
    return extra === 0 ? null : { seat: highest.seat, cents: extra };
}

/**
 * Pays every pot to its best hand and returns the cents each winning seat gets. A tie splits the
 * pot, and cents that do not divide go one each to the first winners left of the button.
 * A pot with a single eligible seat needs no score, so nobody has to show.
 */
export function awardPots(
    pots: readonly Pot[],
    scoreBySeat: ReadonlyMap<number, number>,
    buttonSeat: number,
    seatCount: number,
): Map<number, number> {
    const seatsAfterButton = (seat: number): number => (seat - buttonSeat - 1 + seatCount) % seatCount;
    const winnings = new Map<number, number>();
    for (const { cents, eligibleSeats } of pots) {
        const winners = winnersOf(eligibleSeats, scoreBySeat).sort((a, b) => seatsAfterButton(a) - seatsAfterButton(b));
        splitCents(cents, winners.length).forEach((share, index) => {
            const seat = winners[index];
            winnings.set(seat, (winnings.get(seat) ?? 0) + share);
        });
    }
    return winnings;
}

function winnersOf(seats: readonly number[], scoreBySeat: ReadonlyMap<number, number>): number[] {
    if (seats.length === 1) {
        return [...seats];
    }
    const scores = seats.map((seat) => {
        const score = scoreBySeat.get(seat);
        if (score === undefined) {
            throw new Error(`Seat ${seat} is in a shared pot but has no hand to compare.`);
        }
        return score;
    });
    const best = Math.max(...scores);
    return seats.filter((_, index) => scores[index] === best);
}
