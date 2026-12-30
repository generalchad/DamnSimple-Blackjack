import { chipsToCents } from "../../../core/Money";
import { RandomInt } from "../../../core/RandomInt";
import { LineWinRule, PaysByCount, SlotMachine, SlotSymbol, takesStake } from "./SlotMachines";

export interface LineWin {
    /** Index into the machine's `lines`. */
    readonly line: number;
    /** The rule that paid, by its name in the pay table. */
    readonly name: string;
    /** How many reels the run covers, from the first. */
    readonly count: number;
    readonly payoutCents: number;
}

export interface SpinResult {
    /** The strip position each reel shows on its top row. With the machine, this fixes the whole result. */
    readonly stops: readonly number[];
    /** The symbols showing, by reel and then from the top row down. */
    readonly window: ReadonlyArray<readonly SlotSymbol[]>;
    readonly lineWins: readonly LineWin[];
    readonly scatterCount: number;
    readonly scatterPayoutCents: number;
    /** Everything the spin pays back. The stake is spent either way and is not part of it. */
    readonly payoutCents: number;
}

/** Draws a fair stop for every reel and works out what it pays. */
export function spin(machine: SlotMachine, stakeChips: number, randomInt: RandomInt): SpinResult {
    return evaluateStops(
        machine,
        stakeChips,
        machine.reels.map((reel) => randomInt(reel.length)),
    );
}

/** Works out a spin from its stops, so a saved or online spin can be shown again exactly. */
export function evaluateStops(machine: SlotMachine, stakeChips: number, stops: readonly number[]): SpinResult {
    if (!takesStake(machine, stakeChips)) {
        throw new RangeError(`${machine.name} does not take a stake of ${stakeChips} chips.`);
    }
    if (stops.length !== machine.reels.length || stops.some((stop, reel) => machine.reels[reel][stop] === undefined)) {
        throw new RangeError(`${machine.name} has no stops ${stops.join(", ")}.`);
    }

    const stakeCents = chipsToCents(stakeChips);
    const lineStakeCents = stakeCents / machine.lines.length;
    const window = stops.map((stop, reel) => {
        const symbols = machine.reels[reel];
        return Array.from({ length: machine.rows }, (_, row) => symbols[(stop + row) % symbols.length]);
    });
    const lineWins = machine.lines.flatMap((rows, line) => {
        const best = bestLineWin(
            machine.lineWins,
            rows.map((row, reel) => window[reel][row]),
        );
        return best === null
            ? []
            : [{ line, name: best.name, count: best.count, payoutCents: best.multiple * lineStakeCents }];
    });
    const scatterCount = window.flat().filter((symbol) => symbol === machine.scatter?.symbol).length;
    const scatterPayoutCents = (machine.scatter?.pays[scatterCount] ?? 0) * stakeCents;

    return {
        stops: [...stops],
        window,
        lineWins,
        scatterCount,
        scatterPayoutCents,
        payoutCents: lineWins.reduce((total, win) => total + win.payoutCents, scatterPayoutCents),
    };
}

/** The best paying win on one line, or null. A line pays only once, however many wins it fits. */
function bestLineWin(
    rules: readonly LineWinRule[],
    symbols: readonly SlotSymbol[],
): { name: string; count: number; multiple: number } | null {
    let best: { name: string; count: number; multiple: number } | null = null;
    for (const { name, accepts, pays } of rules) {
        const firstMiss = symbols.findIndex((symbol) => !accepts.includes(symbol));
        const count = firstMiss === -1 ? symbols.length : firstMiss;
        const multiple = payFor(pays, count);
        if (multiple > (best?.multiple ?? 0)) {
            best = { name, count, multiple };
        }
    }
    return best;
}

function payFor(pays: PaysByCount, count: number): number {
    return pays[count] ?? 0;
}
