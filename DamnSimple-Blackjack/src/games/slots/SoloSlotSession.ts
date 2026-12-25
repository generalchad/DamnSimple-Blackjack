import { DEFAULT_FUNDS } from "../../Constants";
import { chipsToCents } from "../../core/Money";
import { RandomInt } from "../../core/RandomInt";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import { playSlot, readSlotState, SlotAction, SlotState } from "./rules/SlotEngine";
import { SlotMachine } from "./rules/SlotMachines";
import { evaluateStops, SpinResult } from "./rules/SlotSpin";

const STARTING_CENTS = chipsToCents(DEFAULT_FUNDS);

/** A slot machine played in the page, with the wallet that every solo game shares. */
export class SoloSlotSession {
    private state: SlotState;
    private cents: number;

    constructor(
        public readonly machine: SlotMachine,
        private readonly wallet: CasinoWalletStorage,
        private readonly randomInt: RandomInt,
    ) {
        this.state = readSlotState(machine, wallet.loadRound(machine.id));
        this.cents = wallet.loadCents(STARTING_CENTS);
    }

    /** Everything the player has, with the last spin's win already in it. */
    public get balanceCents(): number {
        return this.cents;
    }

    public get stakeChips(): number {
        return this.state.stakeChips;
    }

    public get lastSpin(): SpinResult | null {
        const { lastSpin } = this.state;
        return lastSpin === null ? null : evaluateStops(this.machine, lastSpin.stakeChips, lastSpin.stops);
    }

    /** The next stake up or down, or null at the end of the list. */
    public stakeBeside(step: 1 | -1): number | null {
        const { stakesChips } = this.machine;
        return stakesChips[stakesChips.indexOf(this.stakeChips) + step] ?? null;
    }

    public get canSpin(): boolean {
        return chipsToCents(this.stakeChips) <= this.cents;
    }

    /** True when the player cannot afford any stake. */
    public get isOutOfFunds(): boolean {
        return this.cents < chipsToCents(Math.min(...this.machine.stakesChips));
    }

    public chooseStake(stakeChips: number): void {
        this.play({ type: "chooseStake", stakeChips });
    }

    /** Spins, settles and saves, all before it returns. Null if the player cannot afford the stake. */
    public spin(): SpinResult | null {
        return this.play({ type: "spin" });
    }

    public resetFunds(): void {
        this.cents = STARTING_CENTS;
        this.wallet.saveCents(this.cents);
    }

    private play(action: SlotAction): SpinResult | null {
        const step = playSlot(this.machine, this.state, action, this.cents, this.randomInt);
        if (!step.ok) {
            return null;
        }
        this.state = step.state;
        if (step.result !== null) {
            // One write both takes the stake and pays the win. The saved spin after it only says what to show.
            this.cents = step.balanceCents;
            this.wallet.saveCents(this.cents);
        }
        this.wallet.saveRound(this.machine.id, this.state);
        return step.result;
    }
}
