import { BetZoneDescriptor, ZoneBets } from "../core/CasinoStationSession";

/** Compares amounts to the cent, because adding up chips with cents drifts in binary. */
function toCents(chips: number): number {
    return Math.round(chips * 100);
}

/** What a player may stake. Where only whole chips are taken, the balance's cents stay out of every bet. */
export function bettingFunds(balance: number, wholeChipsOnly: boolean): number {
    return wholeChipsOnly ? Math.floor(balance) : balance;
}

export function openingBets(zones: readonly BetZoneDescriptor[]): ZoneBets {
    return Object.fromEntries(zones.map((zone) => [zone.id, zone.openingBet]));
}

export function totalBet(bets: ZoneBets): number {
    return Object.values(bets).reduce((sum, bet) => sum + bet, 0);
}

/** Adds a chip to a zone. All the bets together never pass the funds, so the last chip goes all in. */
export function addChip(bets: ZoneBets, zoneId: string, value: number, funds: number): ZoneBets {
    const bet = bets[zoneId] ?? 0;
    const fundsForZone = funds - totalBet({ ...bets, [zoneId]: 0 });
    return { ...bets, [zoneId]: Math.max(0, Math.min(bet + value, fundsForZone)) };
}

/** Takes a chip off a zone, stopping at an empty bet. */
export function removeChip(bets: ZoneBets, zoneId: string, value: number): ZoneBets {
    return { ...bets, [zoneId]: Math.max(0, (bets[zoneId] ?? 0) - value) };
}

/** Cuts the bets down to the funds, keeping the earlier zones' bets first. */
export function fitToFunds(bets: ZoneBets, funds: number): ZoneBets {
    let remaining = Math.max(0, funds);
    return Object.fromEntries(
        Object.entries(bets).map(([zoneId, bet]) => {
            const kept = Math.min(bet, remaining);
            remaining -= kept;
            return [zoneId, kept];
        }),
    );
}

/** Whether another chip would raise a bet. */
export function canAddChip(bets: ZoneBets, funds: number): boolean {
    return toCents(totalBet(bets)) < toCents(funds);
}

/** Whether the round can start: something is bet, no zone is under its minimum, and the funds cover it all. */
export function canConfirmBets(zones: readonly BetZoneDescriptor[], bets: ZoneBets, funds: number): boolean {
    const total = totalBet(bets);
    const isUnderMinimum = zones.some(({ id, minBet }) => (bets[id] ?? 0) > 0 && bets[id] < minBet);
    return total > 0 && !isUnderMinimum && toCents(total) <= toCents(funds);
}
