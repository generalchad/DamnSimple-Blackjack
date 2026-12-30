import { chipsToCents } from "../../../core/Money";
import { RandomInt } from "../../../core/RandomInt";
import { isRecord } from "../../../utils/isRecord";
import { SlotMachine, takesStake } from "./SlotMachines";
import { evaluateStops, spin, SpinResult } from "./SlotSpin";

/** What a spin needs to be shown again. The machine works out the rest. */
export interface SavedSpin {
    readonly stakeChips: number;
    readonly stops: readonly number[];
    readonly isFree: boolean;
}

/** Free spins that are not over yet. */
export interface FreeSpins {
    readonly left: number;
    /** The stake of the spin that won them. */
    readonly stakeChips: number;
    /** How many there have been so far, and what they won. */
    readonly played: number;
    readonly wonCents: number;
}

/** One player's machine between spins. Their balance is not part of it, because every game shares one wallet. */
export interface SlotState {
    /** What the next spin costs. It is 0 for somebody who took all their chips back. */
    readonly stakeChips: number;
    readonly lastSpin: SavedSpin | null;
    /** The next spin is one of these, if there are any. The last round of them stays here until the next paid spin. */
    readonly freeSpins: FreeSpins | null;
}

/** Whether the next spin costs nothing. */
export function hasFreeSpin({ freeSpins }: SlotState): boolean {
    return freeSpins !== null && freeSpins.left > 0;
}

export type SlotAction = { readonly type: "chooseStake"; readonly stakeChips: number } | { readonly type: "spin" };

export type SlotError = "INVALID_STAKE" | "INSUFFICIENT_FUNDS" | "FREE_SPINS_LEFT";

export type SlotStep =
    | {
          readonly ok: true;
          readonly state: SlotState;
          readonly balanceCents: number;
          /** What the action's spin came to, or null if it was not a spin. */
          readonly result: SpinResult | null;
      }
    | { readonly ok: false; readonly error: SlotError };

export function newSlotState(): SlotState {
    return { stakeChips: 1, lastSpin: null, freeSpins: null };
}

function canStand(machine: SlotMachine, stakeChips: number): boolean {
    return stakeChips === 0 || takesStake(machine, stakeChips);
}

/**
 * Plays one action. A spin takes the stake and pays the win in the same step, so there is never a spin that has
 * been paid for but not settled. Whoever shows it can take their time, and nothing is lost if they are cut off.
 */
export function playSlot(
    machine: SlotMachine,
    state: SlotState,
    action: SlotAction,
    balanceCents: number,
    randomInt: RandomInt,
): SlotStep {
    if (action.type === "chooseStake") {
        const { stakeChips } = action;
        if (hasFreeSpin(state)) {
            return { ok: false, error: "FREE_SPINS_LEFT" };
        }
        return canStand(machine, stakeChips)
            ? { ok: true, state: { ...state, stakeChips }, balanceCents, result: null }
            : { ok: false, error: "INVALID_STAKE" };
    }
    const { stakeChips, freeSpins } = state;
    if (freeSpins !== null && freeSpins.left > 0) {
        const result = spin(machine, freeSpins.stakeChips, randomInt, true);
        return {
            ok: true,
            state: {
                stakeChips,
                lastSpin: { stakeChips: freeSpins.stakeChips, stops: result.stops, isFree: true },
                freeSpins: {
                    stakeChips: freeSpins.stakeChips,
                    left: freeSpins.left - 1 + result.freeSpins,
                    played: freeSpins.played + 1,
                    wonCents: freeSpins.wonCents + result.payoutCents,
                },
            },
            balanceCents: Math.min(balanceCents + result.payoutCents, Number.MAX_SAFE_INTEGER),
            result,
        };
    }
    if (!takesStake(machine, stakeChips)) {
        return { ok: false, error: "INVALID_STAKE" };
    }
    const stakeCents = chipsToCents(stakeChips);
    if (stakeCents > balanceCents) {
        return { ok: false, error: "INSUFFICIENT_FUNDS" };
    }
    const result = spin(machine, stakeChips, randomInt);
    return {
        ok: true,
        state: {
            stakeChips,
            lastSpin: { stakeChips, stops: result.stops, isFree: false },
            freeSpins: result.freeSpins > 0 ? { left: result.freeSpins, stakeChips, played: 0, wonCents: 0 } : null,
        },
        balanceCents: Math.min(balanceCents - stakeCents + result.payoutCents, Number.MAX_SAFE_INTEGER),
        result,
    };
}

/** Reads a saved machine. Whatever is missing or no longer fits the machine starts afresh. */
export function readSlotState(machine: SlotMachine, saved: unknown): SlotState {
    const fresh = newSlotState();
    if (!isRecord(saved)) {
        return fresh;
    }
    const { stakeChips } = saved;
    return {
        stakeChips: typeof stakeChips === "number" && canStand(machine, stakeChips) ? stakeChips : fresh.stakeChips,
        lastSpin: readSpin(machine, saved.lastSpin),
        freeSpins: readFreeSpins(machine, saved.freeSpins),
    };
}

function readFreeSpins(machine: SlotMachine, saved: unknown): FreeSpins | null {
    if (machine.freeSpins === null || !isRecord(saved)) {
        return null;
    }
    const { left, stakeChips, played, wonCents } = saved;
    const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
    return isCount(left) &&
        isCount(played) &&
        isCount(wonCents) &&
        isCount(stakeChips) &&
        takesStake(machine, stakeChips)
        ? { left, stakeChips, played, wonCents }
        : null;
}

function readSpin(machine: SlotMachine, saved: unknown): SavedSpin | null {
    if (!isRecord(saved) || typeof saved.stakeChips !== "number" || !Array.isArray(saved.stops)) {
        return null;
    }
    const spun: SavedSpin = {
        stakeChips: saved.stakeChips,
        stops: saved.stops as number[],
        isFree: saved.isFree === true,
    };
    try {
        evaluateStops(machine, spun.stakeChips, spun.stops, spun.isFree);
        return spun;
    } catch {
        return null;
    }
}
