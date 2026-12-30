import { OUT_OF_CHIPS_ADVICE } from "../Constants";
import { centsToChips, formatChips } from "../core/Money";
import type { SpinResult } from "../games/slots/rules/SlotSpin";
import type { TableMessage } from "./StatusStrip";

/** A slot machine as its player sees it at one moment. */
export interface SlotView {
    readonly machineName: string;
    /** Without the win of a spin that is still turning. */
    readonly shownCents: number;
    readonly stakeChips: number;
    readonly isSpinning: boolean;
    /** The last spin, once its reels have stopped. */
    readonly lastSpin: SpinResult | null;
    readonly canSpin: boolean;
    readonly isOutOfFunds: boolean;
}

/** What the machine's lit strip says. */
export function slotMessage(view: SlotView, currencySign: string): TableMessage {
    const winCents = view.lastSpin?.payoutCents ?? 0;
    if (view.isSpinning) {
        return { text: "Good luck!", tone: "neutral" };
    }
    if (winCents > 0) {
        return { text: `You win ${formatChips(centsToChips(winCents), currencySign)}!`, tone: "win" };
    }
    if (view.isOutOfFunds) {
        return { text: OUT_OF_CHIPS_ADVICE, tone: "neutral" };
    }
    if (view.stakeChips === 0) {
        return { text: "Place a bet to spin", tone: "neutral" };
    }
    if (!view.canSpin) {
        return { text: "Lower your stake to spin", tone: "neutral" };
    }
    return { text: view.lastSpin === null ? "Place your bet and pull" : "No win. Spin again", tone: "neutral" };
}

/** What a screen reader says after a change, or null for a spin that has just begun. */
export function describeSlot(view: SlotView, previous: SlotView | null, currencySign: string): string | null {
    const stake = `Stake ${formatChips(view.stakeChips, currencySign)}.`;
    const funds = `Funds ${formatChips(centsToChips(view.shownCents), currencySign)}.`;
    if (previous === null) {
        return `${view.machineName}. ${stake} ${funds} Press Space to spin.`;
    }
    if (view.isSpinning) {
        return null;
    }
    const { text } = slotMessage(view, currencySign);
    if (previous.isSpinning) {
        return `${/[.!]$/.test(text) ? text : `${text}.`} ${funds}`;
    }
    if (view.stakeChips !== previous.stakeChips) {
        const isNothing = view.stakeChips === 0 && !view.isOutOfFunds;
        return view.canSpin || isNothing
            ? stake
            : `${stake} ${view.isOutOfFunds ? OUT_OF_CHIPS_ADVICE : "Lower your stake to spin."}`;
    }
    return view.shownCents === previous.shownCents ? null : funds;
}
