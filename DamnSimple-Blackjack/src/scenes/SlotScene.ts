import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { formatChips } from "../core/Money";
import { QualityLevel, QualitySettings } from "../Constants";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import type { GamePlace } from "../games/GameFiles";
import { findMechanicalSlot, MechanicalSlot } from "../games/slots/rules/SlotMachines";
import { SoloSlotSession } from "../games/slots/SoloSlotSession";
import { gameRules } from "../ui/GameRules";
import { openGameRules } from "../ui/GameRulesDialog";
import { SLOT_CHIPS } from "../ui/BetChips";
import type { SlotCommand } from "../ui/Shortcuts";
import { SlotUI } from "../ui/SlotUI";
import type { TableMessage } from "../ui/StatusStrip";
import { browserRandomInt } from "../utils/browserRandomInt";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import type { FloorSeat, StationScene } from "./StationScene";
import { FloorKit } from "./floor/FloorKit";
import { MECHANICAL_VIEW, PUSH_BUTTON } from "./slots/CabinetLayout";
import { CabinetTouch } from "./slots/CabinetTouch";
import { HandlePull } from "./slots/HandlePull";
import { CELEBRATION, LampMood } from "./slots/LampShow";
import { MachineEyes } from "./slots/MachineEyes";
import { SlotArms } from "./slots/SlotArms";
import { SlotCabinet } from "./slots/SlotCabinet";
import { SlotPlayer } from "./slots/SlotPlayer";

/** How much faster the reels run once the player asks them to stop. */
const HURRY = 7;
/** The longest moment to show in one frame, so that a slow one does not skip the landing. */
const MAX_STEP_SECONDS = 0.1;
/** How long the marks on a win take to fade out and in again, in seconds. */
const WIN_PULSE = 1.4;

/** A mechanical slot machine on the casino floor, as the player on its stool sees it. */
export class SlotScene implements StationScene {
    private readonly kit: FloorKit;
    private readonly machine: MechanicalSlot;
    private readonly session: SoloSlotSession;
    private readonly cabinet: SlotCabinet;
    private readonly eyes: MachineEyes;
    private readonly ui: SlotUI;
    private readonly arms = new SlotArms(prefersReducedMotion);
    private readonly player: SlotPlayer;
    private readonly handle: HandlePull;
    private readonly seat: FloorSeat;
    /** Null while the reels are at rest. The spin itself is settled and saved before they set off. */
    private turning: { seconds: number; pace: number } | null = null;
    /** Since the reels stopped, in seconds. */
    private restSeconds = 0;
    private currencySign = "$";
    private rules: { close(): void } | null = null;
    private shownMessage: TableMessage | null = null;
    private shownBet = "";

    constructor({ kind, scene, hud, onOpenSettings, options: { floorSeat } }: GamePlace) {
        if (floorSeat === undefined) {
            throw new Error("A slot machine stands only on the casino floor.");
        }
        this.seat = floorSeat;
        const machine = findMechanicalSlot(kind);
        this.machine = machine;
        this.session = new SoloSlotSession(machine, new CasinoWalletStorage(), browserRandomInt);

        this.kit = new FloorKit(scene);
        const { x, z, rotationY } = floorSeat.placement;
        // A cabinet is built from its player's side, which is half a turn from a dealer's.
        this.kit.moveTo({ x, y: 0, z, rotationY: rotationY - Math.PI });
        this.cabinet = new SlotCabinet(this.kit, machine, this.session.lastSpin?.stops ?? null);
        this.cabinet.reels.turnTo(this.cabinet.reels.duration);
        this.restSeconds = CELEBRATION;
        this.player = new SlotPlayer(this.kit, this.arms, prefersReducedMotion);
        this.handle = new HandlePull((strength) => this.spin(strength));
        this.ui = new SlotUI(hud, (command) => this.run(command), onOpenSettings);
        this.eyes = new MachineEyes(this.kit, this.player.eyes, MECHANICAL_VIEW, () => this.ui.coveredShare);
        this.kit.own(this.createTouch(scene));

        const observer = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, MAX_STEP_SECONDS));
        });
        this.kit.own({ dispose: () => scene.onBeforeRenderObservable.remove(observer) });
        this.eyes.step(0);
        this.refresh();
    }

    private createTouch(scene: Scene): CabinetTouch {
        const node = this.kit.hang(new TransformNode("slotTouch", scene));
        return new CabinetTouch(node, {
            leverWay: () => this.handle.way,
            onPull: (way) => this.handle.pull(way),
            onLetGo: () => this.handle.letGo(),
            onTapHandle: () => this.pullHandle(),
            onButton: (button, takesBack) => this.pressButton(button, takesBack),
            onTake: () => this.eyes.stopLooking(),
        });
    }

    private get mood(): LampMood {
        if (this.turning !== null) {
            return "turning";
        }
        const hasWon = (this.session.lastSpin?.payoutCents ?? 0) > 0;
        return hasWon && this.restSeconds < CELEBRATION ? "winning" : "waiting";
    }

    private update(seconds: number): void {
        const isInstant = prefersReducedMotion();
        this.eyes.step(seconds);
        this.handle.step(seconds);
        const { handle, cabinet, arms, player } = this;
        cabinet.setLever(handle.way);
        arms.step(seconds, handle.way, handle.isHeld);
        player.step(seconds, this.eyes.leansBack);
        for (let button = 0; button < PUSH_BUTTON.count; button++) {
            cabinet.pushButton(button, arms.depthOf(button));
        }
        cabinet.lamps.step(seconds, this.mood, isInstant);
        if (this.turning !== null) {
            this.turning.seconds += seconds * this.turning.pace;
            this.cabinet.reels.turnTo(this.turning.seconds);
            if (this.turning.seconds >= this.cabinet.reels.duration) {
                this.land();
            }
        } else if (!isInstant) {
            this.restSeconds += seconds;
            this.cabinet.setWinStrength(0.7 + 0.3 * Math.cos((2 * Math.PI * this.restSeconds) / WIN_PULSE));
        }
    }

    private run(command: SlotCommand): void {
        switch (command.action) {
            case "spin":
                this.spinOrStop();
                break;
            case "change": {
                const button = SLOT_CHIPS.findIndex(({ value }) => value === Math.abs(command.chips));
                this.arms.push(button);
                this.changeStake(command.chips);
                break;
            }
            case "clear":
                this.pressButton(SLOT_CHIPS.length, false);
                break;
            case "rules":
                this.openRules();
                break;
            case "leave":
                this.seat.onStandUp();
                break;
            case "openMap":
                // Nothing is at stake between spins, and a spin that is still turning is already paid.
                this.seat.openMap((go) => go());
                break;
        }
    }

    private spinOrStop(): void {
        if (this.turning !== null) {
            this.turning.pace = HURRY;
        } else {
            this.pullHandle();
        }
    }

    /** Pulls the handle for a player who asked for a spin some other way. */
    private pullHandle(): void {
        if (prefersReducedMotion()) {
            this.spin(0);
        } else {
            this.handle.pullByItself();
        }
    }

    /**
     * The handle has let the wheels go.
     * @param strength How hard it was pulled, from 0 to 1. The draw decides where the wheels stop, whatever this is.
     */
    private spin(strength: number): void {
        const result = this.turning === null ? this.session.spin() : null;
        if (result === null) {
            return;
        }
        const { reels } = this.cabinet;
        reels.start(result.stops, strength);
        this.turning = { seconds: prefersReducedMotion() ? reels.duration : 0, pace: 1 };
        this.refresh();
    }

    private pressButton(button: number, takesBack: boolean): void {
        this.arms.push(button);
        const { stakeChips } = this.session;
        if (button < SLOT_CHIPS.length) {
            const { value } = SLOT_CHIPS[button];
            this.changeStake(takesBack ? -value : value);
        } else if (stakeChips > 0) {
            this.changeStake(-stakeChips);
        }
    }

    /** Shows how the spin went, now that the reels have. */
    private land(): void {
        this.turning = null;
        this.restSeconds = 0;
        this.cabinet.reels.turnTo(this.cabinet.reels.duration);
        this.cabinet.setWinStrength(1);
        this.refresh();
    }

    private changeStake(chips: number): void {
        const stake = this.session.stakeWith(chips);
        if (stake !== null && this.turning === null) {
            this.session.chooseStake(stake);
            this.refresh();
        }
    }

    private openRules(): void {
        const { id, name } = this.machine;
        this.rules = openGameRules(name, gameRules(id) ?? [], () => (this.rules = null));
    }

    /** Shows the machine and its player's funds as they are now, with the win kept back while the reels turn. */
    private refresh(): void {
        const { session } = this;
        const { lastSpin } = session;
        const isSpinning = this.turning !== null;
        this.cabinet.showWins(isSpinning ? null : lastSpin);
        this.ui.show({
            machineName: session.machine.name,
            shownCents: session.balanceCents - (isSpinning ? (lastSpin?.payoutCents ?? 0) : 0),
            stakeChips: session.stakeChips,
            isSpinning,
            lastSpin: isSpinning ? null : lastSpin,
            freeSpins: null,
            hint: "Place your bet and pull",
            canSpin: session.canSpin,
            isOutOfFunds: session.isOutOfFunds,
        });
        this.showMessage();
    }

    private showMessage(): void {
        this.showBet();
        const { message } = this.ui;
        if (message !== null && message.text !== this.shownMessage?.text) {
            this.shownMessage = message;
            this.cabinet.showMessage(message.text, message.tone === "win");
        }
    }

    private showBet(): void {
        const amount = formatChips(this.session.stakeChips, this.currencySign);
        if (amount !== this.shownBet) {
            this.shownBet = amount;
            this.cabinet.showBet(amount);
        }
    }

    public getCamera(): UniversalCamera {
        return this.eyes.camera;
    }

    /** The Rules button beside Spin has them all. */
    public getHouseRules(): null {
        return null;
    }

    public setCurrencySign(sign: string): void {
        this.currencySign = sign;
        this.ui.setCurrencySign(sign);
        this.showMessage();
    }

    public applyGraphicsQualitySetting(level: QualityLevel): void {
        this.cabinet.reels.setSymbolSize(QualitySettings[level].textureSize / 2);
    }

    public resetSoloFunds(): void {
        if (this.turning !== null) {
            this.land();
        }
        this.session.resetFunds();
        this.refresh();
    }

    public dispose(): void {
        this.rules?.close();
        this.ui.dispose();
        this.kit.dispose();
    }
}
