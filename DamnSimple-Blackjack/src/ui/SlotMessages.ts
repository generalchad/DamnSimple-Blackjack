import { OUT_OF_CHIPS_ADVICE } from "../Constants";
import { centsToChips, formatChips } from "../core/Money";
import type { FreeSpins } from "../games/slots/rules/SlotEngine";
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
    /** Null while the reels turn, so that nothing gives away how the spin ends. */
    readonly freeSpins: FreeSpins | null;
    /** What to do before the first spin. */
    readonly hint: string;
    readonly canSpin: boolean;
    readonly isOutOfFunds: boolean;
}

/** What the machine says it paid, or null if it paid nothing. */
function prizeOf({ lastSpin, freeSpins }: SlotView, currencySign: string): string | null {
    const money = (cents: number): string => formatChips(centsToChips(cents), currencySign);
    if (lastSpin?.isFree === true && freeSpins?.left === 0 && freeSpins.wonCents > 0) {
        return `Your free spins won ${money(freeSpins.wonCents)}!`;
    }
    const prizes = [
        ...((lastSpin?.payoutCents ?? 0) > 0 ? [money(lastSpin!.payoutCents)] : []),
        ...((lastSpin?.freeSpins ?? 0) > 0 ? [`${lastSpin!.freeSpins} free spins`] : []),
    ];
    return prizes.length === 0 ? null : `You win ${prizes.join(" and ")}!`;
}

/** Whether a free spin waits. Its stake was placed with the spin that won it, so nobody can change it. */
export function hasFreeSpinLeft({ freeSpins }: SlotView): boolean {
    return freeSpins !== null && freeSpins.left > 0;
}

/** What the machine's lit strip says. */
export function slotMessage(view: SlotView, currencySign: string): TableMessage {
    if (view.isSpinning) {
        return { text: "Good luck!", tone: "neutral" };
    }
    const prize = prizeOf(view, currencySign);
    if (prize !== null) {
        return { text: prize, tone: "win" };
    }
    if (view.freeSpins !== null && view.freeSpins.left > 0) {
        return { text: `Free spins left: ${view.freeSpins.left}`, tone: "neutral" };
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
    return { text: view.lastSpin === null ? view.hint : "No win. Spin again", tone: "neutral" };
}

/** What a screen reader says after a change, or null for a spin that has just begun. */
export function describeSlot(view: SlotView, previous: SlotView | null, currencySign: string): string | null {
    const stake = `Stake ${formatChips(view.stakeChips, currencySign)}.`;
    const funds = `Funds ${formatChips(centsToChips(view.shownCents), currencySign)}.`;
    if (previous === null) {
        const free = hasFreeSpinLeft(view) ? `Free spins left: ${view.freeSpins?.left}. ` : "";
        return `${view.machineName}. ${stake} ${funds} ${free}Press Space to spin.`;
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
