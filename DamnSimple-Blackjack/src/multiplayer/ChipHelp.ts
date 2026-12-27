import { chipsToCents } from "../core/Money";
import type { PrivateStateMeta } from "./TableGame";

/** The Concierge refills an online player whose wallet and live bets together are below this. */
export const CONCIERGE_BELOW_CENTS = chipsToCents(100);

/** What a player has: in the wallet, and in bets that are not settled yet. */
export interface PlayerChips {
    readonly balanceCents: number;
    readonly stakeCents: number;
}

/** Whether a player who cannot make the smallest bet, and has none in play, may start again now. */
export function canResetChips(
    { balanceCents, stakeCents }: PlayerChips,
    smallestBetCents: number,
    { resetCooldownEndsAtMs }: Pick<PrivateStateMeta, "resetCooldownEndsAtMs">,
    nowMs: number,
): boolean {
    const hasWaited = resetCooldownEndsAtMs === null || nowMs >= resetCooldownEndsAtMs;
    return balanceCents < smallestBetCents && stakeCents === 0 && hasWaited;
}

/** When the Chip Runner may bring this player chips, or null while they have enough. */
export function runnerAvailableAtMs(
    { balanceCents, stakeCents }: PlayerChips,
    { conciergeCooldownEndsAtMs }: Pick<PrivateStateMeta, "conciergeCooldownEndsAtMs">,
    nowMs: number,
): number | null {
    return balanceCents + stakeCents >= CONCIERGE_BELOW_CENTS ? null : (conciergeCooldownEndsAtMs ?? nowMs);
}
