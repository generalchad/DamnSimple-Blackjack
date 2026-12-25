import { chipsToCents } from "../../../core/Money";
import { RandomInt } from "../../../core/RandomInt";
import { SlotMachine } from "./SlotMachines";
import { evaluateStops, spin, SpinResult } from "./SlotSpin";

/** What a spin needs to be shown again. The machine works out the rest. */
export interface SavedSpin {
    readonly stakeChips: number;
    readonly stops: readonly number[];
}

/** One player's machine between spins. Their balance is not part of it, because every game shares one wallet. */
export interface SlotState {
    readonly stakeChips: number;
    readonly lastSpin: SavedSpin | null;
}

export type SlotAction = { readonly type: "chooseStake"; readonly stakeChips: number } | { readonly type: "spin" };

export type SlotError = "INVALID_STAKE" | "INSUFFICIENT_FUNDS";

export type SlotStep =
    | {
          readonly ok: true;
          readonly state: SlotState;
          readonly balanceCents: number;
          /** What the action's spin came to, or null if it was not a spin. */
          readonly result: SpinResult | null;
      }
    | { readonly ok: false; readonly error: SlotError };

export function newSlotState(machine: SlotMachine): SlotState {
    return { stakeChips: machine.stakesChips[0], lastSpin: null };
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
        return machine.stakesChips.includes(stakeChips)
            ? { ok: true, state: { ...state, stakeChips }, balanceCents, result: null }
            : { ok: false, error: "INVALID_STAKE" };
    }
    const { stakeChips } = state;
    const stakeCents = chipsToCents(stakeChips);
    if (stakeCents > balanceCents) {
        return { ok: false, error: "INSUFFICIENT_FUNDS" };
    }
    const result = spin(machine, stakeChips, randomInt);
    return {
        ok: true,
        state: { stakeChips, lastSpin: { stakeChips, stops: result.stops } },
        balanceCents: Math.min(balanceCents - stakeCents + result.payoutCents, Number.MAX_SAFE_INTEGER),
        result,
    };
}

/** Reads a saved machine. Whatever is missing or no longer fits the machine starts afresh. */
export function readSlotState(machine: SlotMachine, saved: unknown): SlotState {
    const fresh = newSlotState(machine);
    if (!isRecord(saved)) {
        return fresh;
    }
    const isStake = (value: unknown): value is number => machine.stakesChips.some((stake) => stake === value);
    return {
        stakeChips: isStake(saved.stakeChips) ? saved.stakeChips : fresh.stakeChips,
        lastSpin: readSpin(machine, saved.lastSpin),
    };
}

function readSpin(machine: SlotMachine, saved: unknown): SavedSpin | null {
    if (!isRecord(saved) || typeof saved.stakeChips !== "number" || !Array.isArray(saved.stops)) {
        return null;
    }
    const spun: SavedSpin = { stakeChips: saved.stakeChips, stops: saved.stops as number[] };
    try {
        evaluateStops(machine, spun.stakeChips, spun.stops);
        return spun;
    } catch {
        return null;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}
