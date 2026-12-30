/** How a win is celebrated: how large it is called, how long its amount counts up, and how many coins fly. */
export interface WinShow {
    readonly title: string | null;
    /** How long the amount takes to count up. */
    readonly counting: number;
    /** How long all of it lasts, unless the player goes on. */
    readonly seconds: number;
    readonly coins: number;
}

/** Shows for wins from this many times the stake on, the largest first. */
const SHOWS: ReadonlyArray<WinShow & { readonly from: number }> = [
    { from: 60, title: "Cosmic Win", counting: 5, seconds: 7, coins: 90 },
    { from: 25, title: "Huge Win", counting: 3.4, seconds: 5, coins: 60 },
    { from: 10, title: "Big Win", counting: 2.2, seconds: 3.6, coins: 36 },
    { from: 1, title: null, counting: 0.9, seconds: 1.8, coins: 10 },
    { from: 0, title: null, counting: 0.4, seconds: 1.1, coins: 0 },
];

/** Null for a spin that won nothing. */
export function showOfWin(payoutCents: number, stakeCents: number): WinShow | null {
    if (payoutCents <= 0) {
        return null;
    }
    return SHOWS.find(({ from }) => payoutCents >= from * stakeCents)!;
}

/** What the counter shows some time into a win. It ends on the exact amount. */
export function countedCents(payoutCents: number, { counting }: WinShow, seconds: number): number {
    const share = Math.min(1, Math.max(0, seconds / counting));
    return share === 1 ? payoutCents : Math.floor(payoutCents * share * (2 - share));
}
