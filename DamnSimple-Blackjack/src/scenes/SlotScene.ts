import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { VIEW_DISTANCE } from "../casino/floor/FloorView";
import { QualityLevel, QualitySettings } from "../Constants";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import type { GamePlace } from "../games/GameFiles";
import { findSlotMachine } from "../games/slots/rules/SlotMachines";
import { SoloSlotSession } from "../games/slots/SoloSlotSession";
import { gameRules } from "../ui/GameRules";
import { openGameRules } from "../ui/GameRulesDialog";
import type { SlotShortcut } from "../ui/Shortcuts";
import { SlotUI } from "../ui/SlotUI";
import type { TableMessage } from "../ui/StatusStrip";
import { browserRandomInt } from "../utils/browserRandomInt";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import { FLOOR_LAYER } from "./SceneLayers";
import type { FloorSeat, StationScene } from "./StationScene";
import { FloorKit, toScene } from "./floor/FloorKit";
import { CABINET, frameCabinet, PLAYER_FIELD_OF_VIEW } from "./slots/CabinetLayout";
import { SPIN_DURATION } from "./slots/ReelMotion";
import { SlotCabinet } from "./slots/SlotCabinet";

const NEAREST_VIEW = 0.05;
/** How much faster the reels run once the player asks them to stop. */
const HURRY = 7;
/** The longest moment to show in one frame, so that a slow one does not skip the landing. */
const MAX_STEP_SECONDS = 0.1;
/** How long the marks on a win take to fade out and in again, in seconds. */
const WIN_PULSE = 1.4;

/** A slot machine on the casino floor, with its player close enough to see the reels and the frame round them. */
export class SlotScene implements StationScene {
    private readonly kit: FloorKit;
    private readonly session: SoloSlotSession;
    private readonly cabinet: SlotCabinet;
    private readonly camera: UniversalCamera;
    private readonly ui: SlotUI;
    private readonly seat: FloorSeat;
    /** Null while the reels are at rest. The spin itself is settled and saved before they set off. */
    private turning: { seconds: number; pace: number } | null = null;
    private winSeconds = 0;
    private rules: { close(): void } | null = null;
    private shownMessage: TableMessage | null = null;

    constructor({ kind, scene, hud, onOpenSettings, options: { floorSeat } }: GamePlace) {
        if (floorSeat === undefined) {
            throw new Error("A slot machine stands only on the casino floor.");
        }
        this.seat = floorSeat;
        const machine = findSlotMachine(kind);
        this.session = new SoloSlotSession(machine, new CasinoWalletStorage(), browserRandomInt);

        this.kit = new FloorKit(scene);
        const { x, z, rotationY } = floorSeat.placement;
        // A cabinet is built from its player's side, which is half a turn from a dealer's.
        this.kit.moveTo({ x, y: 0, z, rotationY: rotationY - Math.PI });
        this.cabinet = new SlotCabinet(this.kit, machine, this.session.lastSpin?.stops ?? null);
        this.cabinet.reels.turnTo(SPIN_DURATION);
        this.camera = this.createCamera(scene);
        this.ui = new SlotUI(hud, (command) => this.run(command), onOpenSettings);

        const observer = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, MAX_STEP_SECONDS));
        });
        this.kit.own({ dispose: () => scene.onBeforeRenderObservable.remove(observer) });
        this.frame();
        this.refresh();
    }

    private createCamera(scene: Scene): UniversalCamera {
        const camera = this.kit.hang(new UniversalCamera("slotCamera", Vector3.Zero(), scene));
        camera.fov = PLAYER_FIELD_OF_VIEW;
        camera.minZ = toScene(NEAREST_VIEW);
        camera.maxZ = toScene(VIEW_DISTANCE);
        camera.layerMask |= FLOOR_LAYER;
        return camera;
    }

    /** Keeps the reels and their frame in view above the buttons, whatever the size of either. */
    private frame(): void {
        const engine = this.kit.scene.getEngine();
        const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
        const { eyeHeight, distance } = frameCabinet(aspect, this.ui.coveredShare);
        this.camera.position.set(0, toScene(eyeHeight), -toScene(CABINET.depth / 2 + distance));
    }

    private update(seconds: number): void {
        this.frame();
        if (this.turning !== null) {
            this.turning.seconds += seconds * this.turning.pace;
            this.cabinet.reels.turnTo(this.turning.seconds);
            if (this.turning.seconds >= SPIN_DURATION) {
                this.land();
            }
        } else if (!prefersReducedMotion()) {
            this.winSeconds += seconds;
            this.cabinet.setWinStrength(0.7 + 0.3 * Math.cos((2 * Math.PI * this.winSeconds) / WIN_PULSE));
        }
    }

    private run(command: SlotShortcut): void {
        switch (command) {
            case "spin":
                this.spinOrStop();
                break;
            case "raiseStake":
                this.changeStake(1);
                break;
            case "lowerStake":
                this.changeStake(-1);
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
            return;
        }
        const result = this.session.spin();
        if (result === null) {
            return;
        }
        this.cabinet.reels.start(result.stops);
        this.turning = { seconds: prefersReducedMotion() ? SPIN_DURATION : 0, pace: 1 };
        this.refresh();
    }

    /** Shows how the spin went, now that the reels have. */
    private land(): void {
        this.turning = null;
        this.winSeconds = 0;
        this.cabinet.reels.turnTo(SPIN_DURATION);
        this.cabinet.setWinStrength(1);
        this.refresh();
    }

    private changeStake(step: 1 | -1): void {
        const stake = this.session.stakeBeside(step);
        if (stake !== null && this.turning === null) {
            this.session.chooseStake(stake);
            this.refresh();
        }
    }

    private openRules(): void {
        const { id, name } = this.session.machine;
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
            canSpin: session.canSpin,
            canRaise: !isSpinning && session.stakeBeside(1) !== null,
            canLower: !isSpinning && session.stakeBeside(-1) !== null,
            isOutOfFunds: session.isOutOfFunds,
        });
        this.showMessage();
    }

    private showMessage(): void {
        const { message } = this.ui;
        if (message !== null && message.text !== this.shownMessage?.text) {
            this.shownMessage = message;
            this.cabinet.showMessage(message.text, message.tone === "win");
        }
    }

    public getCamera(): UniversalCamera {
        return this.camera;
    }

    /** The Rules button beside Spin has them all. */
    public getHouseRules(): null {
        return null;
    }

    public setCurrencySign(sign: string): void {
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
