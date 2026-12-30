import { DEFAULT_FUNDS } from "../../Constants";
import { chipsToCents, maxWholeChipBet } from "../../core/Money";
import { RandomInt } from "../../core/RandomInt";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import { FreeSpins, hasFreeSpin, playSlot, readSlotState, SlotAction, SlotState } from "./rules/SlotEngine";
import { SlotMachine, takesStake } from "./rules/SlotMachines";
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
        return lastSpin === null
            ? null
            : evaluateStops(this.machine, lastSpin.stakeChips, lastSpin.stops, lastSpin.isFree);
    }

    /** The free spins that are not over, or the round of them that the last spin ended. */
    public get freeSpins(): FreeSpins | null {
        return this.state.freeSpins;
    }

    /**
     * The stake after a chip is added to it, or taken from it with a value below zero. It goes no further than the
     * machine and the player's funds do. Null when that changes nothing.
     */
    public stakeWith(chips: number): number | null {
        if (hasFreeSpin(this.state)) {
            return null;
        }
        const most = Math.min(this.machine.mostStakeChips, maxWholeChipBet(this.cents));
        const wanted = Math.max(0, this.stakeChips + chips);
        const next = chips > 0 ? Math.max(this.stakeChips, Math.min(most, wanted)) : wanted;
        return next === this.stakeChips ? null : next;
    }

    public get canSpin(): boolean {
        const { stakeChips } = this;
        return (
            hasFreeSpin(this.state) || (takesStake(this.machine, stakeChips) && chipsToCents(stakeChips) <= this.cents)
        );
    }

    /** True when the player cannot afford any stake. */
    public get isOutOfFunds(): boolean {
        return this.cents < chipsToCents(1) && !hasFreeSpin(this.state);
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
