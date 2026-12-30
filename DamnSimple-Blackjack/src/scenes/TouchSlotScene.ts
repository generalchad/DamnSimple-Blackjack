import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { STATION_KINDS } from "../casino/floor/StationKinds";
import { QualityLevel, QualitySettings } from "../Constants";
import { centsToChips, chipsToCents, formatChips } from "../core/Money";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import type { GamePlace } from "../games/GameFiles";
import { TOUCH_SLOT } from "../games/slots/rules/SlotMachines";
import type { SpinResult } from "../games/slots/rules/SlotSpin";
import { SoloSlotSession } from "../games/slots/SoloSlotSession";
import { SLOT_CHIPS } from "../ui/BetChips";
import { gameRules } from "../ui/GameRules";
import { openGameRules } from "../ui/GameRulesDialog";
import type { SlotCommand } from "../ui/Shortcuts";
import { SlotUI } from "../ui/SlotUI";
import { browserRandomInt } from "../utils/browserRandomInt";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import type { FloorSeat, StationScene } from "./StationScene";
import { FloorKit } from "./floor/FloorKit";
import { CELEBRATION, LampMood } from "./slots/LampShow";
import { MachineEyes } from "./slots/MachineEyes";
import { SlotPlayer } from "./slots/SlotPlayer";
import { PUSH_SECONDS, TapHands } from "./slots/TapHands";
import { TouchCabinet } from "./touchslot/TouchCabinet";
import { chipSpot, SPIN_SPOT, TOUCH_VIEW } from "./touchslot/TouchLayout";
import { TouchTaps } from "./touchslot/TouchTaps";
import { countedCents, showOfWin, WinShow } from "./touchslot/WinShow";

/** How much faster the reels run once the player asks them to stop. */
const HURRY = 6;
/** The longest moment to show in one frame, so that a slow one does not skip the landing. */
const MAX_STEP_SECONDS = 0.1;
/** How long the screen says that free spins were won, and what all of them came to, in seconds. */
const FREE_SPINS_WON = 2.4;
const FREE_SPINS_OVER = 3.2;
/** Between a free spin that won nothing and the next one, in seconds. */
const BREATH = 0.6;

/** What the screen shows after a spin, one after another. */
type Act =
    | { readonly kind: "win"; readonly seconds: number; readonly show: WinShow }
    | { readonly kind: "won"; readonly seconds: number; readonly count: number }
    | { readonly kind: "over"; readonly seconds: number; readonly cents: number }
    | { readonly kind: "breath"; readonly seconds: number };

/** The touch screen slot machine on the casino floor, as the player on its stool sees it. */
export class TouchSlotScene implements StationScene {
    private readonly kit: FloorKit;
    private readonly session = new SoloSlotSession(TOUCH_SLOT, new CasinoWalletStorage(), browserRandomInt);
    private readonly cabinet: TouchCabinet;
    private readonly hands = new TapHands(prefersReducedMotion);
    private readonly player: SlotPlayer;
    private readonly eyes: MachineEyes;
    private readonly ui: SlotUI;
    private readonly seat: FloorSeat;
    /** Null while the reels are at rest. The spin itself is settled and saved before they set off. */
    private turning: { seconds: number; pace: number } | null = null;
    private acts: Act[] = [];
    /** Since the act began that shows now, and since the reels stopped, in seconds. */
    private actSeconds = 0;
    private restSeconds = CELEBRATION;
    /** Since the button was pressed, in seconds. */
    private pressSeconds = Infinity;
    private lightSeconds = 0;
    /** Free spins go on by themselves, but only once the player has started them. */
    private isRunning = false;
    private currencySign = "$";
    private rules: { close(): void } | null = null;

    constructor({ scene, hud, onOpenSettings, options: { floorSeat } }: GamePlace) {
        if (floorSeat === undefined) {
            throw new Error("A slot machine stands only on the casino floor.");
        }
        this.seat = floorSeat;
        this.kit = new FloorKit(scene);
        const { x, z, rotationY } = floorSeat.placement;
        // A machine is built from its player's side, which is half a turn from a dealer's.
        this.kit.moveTo({ x, y: 0, z, rotationY: rotationY - Math.PI });
        const { model } = STATION_KINDS["slots-touch"];
        const color = model.type === "touch-slot" ? model.color : "#000000";
        this.cabinet = new TouchCabinet(this.kit, TOUCH_SLOT, color, this.session.lastSpin?.stops ?? null);
        this.player = new SlotPlayer(this.kit, this.hands, prefersReducedMotion);
        this.ui = new SlotUI(hud, (command) => this.run(command), onOpenSettings);
        this.eyes = new MachineEyes(this.kit, this.player.eyes, TOUCH_VIEW, () => this.ui.coveredShare);
        this.kit.own(
            new TouchTaps(this.kit.hang(new TransformNode("slotTouch", scene)), {
                onSpin: () => this.spinOrStop(),
                onChip: (chip, takesBack) => this.pressChip(chip, takesBack),
                onTake: () => this.eyes.stopLooking(),
            }),
        );
        const observer = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, MAX_STEP_SECONDS));
        });
        this.kit.own({ dispose: () => scene.onBeforeRenderObservable.remove(observer) });
        this.refresh();
        this.update(0);
    }

    private update(seconds: number): void {
        this.eyes.step(seconds);
        this.hands.step(seconds);
        this.player.step(seconds, this.eyes.leansBack);
        this.pressSeconds += seconds;
        this.lightSeconds += seconds;
        this.cabinet.pushButton(this.pressSeconds < PUSH_SECONDS ? 1 : 0);
        const isWaiting = this.turning === null && this.session.canSpin;
        const swell = prefersReducedMotion() ? 1 : 0.5 + 0.5 * Math.sin(this.lightSeconds * 3.4);
        this.cabinet.lightButton(isWaiting ? swell : 0.15);
        if (this.turning !== null) {
            this.turning.seconds += seconds * this.turning.pace;
            if (this.turning.seconds >= this.cabinet.reels.duration) {
                this.land();
            }
        } else {
            this.restSeconds += seconds;
            this.playActs(seconds);
        }
        this.cabinet.lamps.step(seconds, this.mood, prefersReducedMotion());
        this.draw();
    }

    private get mood(): LampMood {
        if (this.turning !== null) {
            return "turning";
        }
        const hasWon = (this.session.lastSpin?.payoutCents ?? 0) > 0;
        return hasWon && this.restSeconds < CELEBRATION ? "winning" : "waiting";
    }

    private playActs(seconds: number): void {
        const act = this.acts.at(0);
        if (act === undefined) {
            return;
        }
        this.actSeconds += seconds;
        if (this.actSeconds >= act.seconds) {
            this.acts.shift();
            this.actSeconds = 0;
            if (this.acts.length === 0) {
                this.goOn();
            }
        }
    }

    /** Plays the next free spin, if there is one. */
    private goOn(): void {
        if (this.isRunning && (this.session.freeSpins?.left ?? 0) > 0) {
            this.spin();
        }
    }

    private draw(): void {
        const { cabinet, session, turning } = this;
        const { lastSpin, freeSpins } = session;
        const isStill = prefersReducedMotion();
        const act = turning === null ? this.acts.at(0) : undefined;
        const seconds = isStill ? 0 : this.restSeconds;
        const result = turning === null ? lastSpin : null;
        cabinet.reels.draw(
            turning?.seconds ?? cabinet.reels.duration,
            result === null ? null : winningPlaces(result),
            seconds,
        );
        const isCovered =
            act?.kind === "won" || act?.kind === "over" || (act?.kind === "win" && act.show.title !== null);
        cabinet.showLines(isCovered ? null : result, this.restSeconds);

        const money = (cents: number): string => formatChips(centsToChips(cents), this.currencySign);
        const paidCents = result?.payoutCents ?? 0;
        const counted =
            act?.kind === "win" && !isStill ? countedCents(paidCents, act.show, this.actSeconds) : paidCents;
        // The spin that is still turning must not give away what it wins.
        const hiddenCents = turning !== null && lastSpin?.isFree === true ? lastSpin.payoutCents : 0;
        const hiddenSpins = turning !== null ? (lastSpin?.freeSpins ?? 0) : 0;
        const left = (freeSpins?.left ?? 0) - hiddenSpins;
        const isRound = freeSpins !== null && (left > 0 || (turning !== null && lastSpin?.isFree === true));
        cabinet.showMeters({
            bet: formatChips(this.stakeNow, this.currencySign),
            win: money(counted),
            // The banner with the free spins is above what most screens show.
            message: isRound && turning !== null ? `Free spins left: ${left}` : (this.ui.message?.text ?? ""),
        });
        cabinet.showBanner(isRound ? { left, won: money(freeSpins.wonCents - hiddenCents) } : null);
        cabinet.showSplash(this.splashOf(act, counted, money));
        cabinet.coins.draw(act?.kind === "win" && !isStill ? act.show.coins : 0, this.actSeconds);
    }

    private splashOf(
        act: Act | undefined,
        counted: number,
        money: (cents: number) => string,
    ): { title: string; amount: string } | null {
        switch (act?.kind) {
            case "win":
                return act.show.title === null ? null : { title: act.show.title, amount: money(counted) };
            case "won":
                return {
                    title: `${act.count} Free Spins`,
                    amount: `Everything pays ×${TOUCH_SLOT.freeSpins?.multiplier}`,
                };
            case "over":
                return { title: "Free Spins Over", amount: `You won ${money(act.cents)}` };
            default:
                return null;
        }
    }

    /** What the spin that shows, or the next one, is played for. */
    private get stakeNow(): number {
        const { freeSpins, stakeChips } = this.session;
        return freeSpins !== null && freeSpins.left > 0 ? freeSpins.stakeChips : stakeChips;
    }

    private run(command: SlotCommand): void {
        switch (command.action) {
            case "spin":
                this.spinOrStop();
                break;
            case "change": {
                const chip = SLOT_CHIPS.findIndex(({ value }) => value === Math.abs(command.chips));
                this.pressChip(chip, command.chips < 0);
                break;
            }
            case "clear":
                this.pressChip(SLOT_CHIPS.length, false);
                break;
            case "rules":
                this.rules = openGameRules(TOUCH_SLOT.name, gameRules("slots-touch") ?? [], () => (this.rules = null));
                break;
            case "leave":
                this.seat.onStandUp();
                break;
            case "openMap":
                // Every spin is paid before it turns, and free spins that are left wait for the player.
                this.seat.openMap((go) => go());
                break;
        }
    }

    private spinOrStop(): void {
        this.hands.tap("right", SPIN_SPOT);
        this.pressSeconds = 0;
        if (this.turning !== null) {
            this.turning.pace = HURRY;
            return;
        }
        // A press during a show goes on to what comes after it. What was won is in the funds already.
        this.isRunning = true;
        this.spin();
    }

    private spin(): void {
        const result = this.session.spin();
        if (result === null) {
            return;
        }
        this.acts = [];
        this.actSeconds = 0;
        this.cabinet.reels.start(result);
        this.turning = { seconds: prefersReducedMotion() ? this.cabinet.reels.duration : 0, pace: 1 };
        this.refresh();
    }

    /** The reels have stopped: shows how the spin went, and then goes on with the free spins. */
    private land(): void {
        this.turning = null;
        this.restSeconds = 0;
        this.actSeconds = 0;
        const { lastSpin, freeSpins } = this.session;
        if (lastSpin !== null) {
            const stake = lastSpin.isFree ? (freeSpins?.stakeChips ?? 1) : this.session.stakeChips;
            const show = showOfWin(lastSpin.payoutCents, chipsToCents(stake));
            const isLast = lastSpin.isFree && freeSpins?.left === 0;
            this.acts = [
                ...(show === null ? [] : [{ kind: "win", seconds: show.seconds, show } as const]),
                ...(lastSpin.freeSpins === 0
                    ? []
                    : [{ kind: "won", seconds: FREE_SPINS_WON, count: lastSpin.freeSpins } as const]),
                ...(isLast ? [{ kind: "over", seconds: FREE_SPINS_OVER, cents: freeSpins.wonCents } as const] : []),
            ];
            if (this.acts.length === 0 && (freeSpins?.left ?? 0) > 0) {
                this.acts = [{ kind: "breath", seconds: BREATH }];
            }
        }
        this.refresh();
    }

    private pressChip(chip: number, takesBack: boolean): void {
        this.hands.tap(chip < SLOT_CHIPS.length / 2 ? "left" : "right", chipSpot(chip));
        const { stakeChips } = this.session;
        const { value } = SLOT_CHIPS[chip] ?? { value: stakeChips };
        const stake = this.session.stakeWith(takesBack || chip >= SLOT_CHIPS.length ? -value : value);
        if (stake !== null && this.turning === null) {
            this.session.chooseStake(stake);
            this.refresh();
        }
    }

    /** Shows the player's funds as they are now, with the win kept back while the reels turn. */
    private refresh(): void {
        const { session } = this;
        const { lastSpin } = session;
        const isSpinning = this.turning !== null;
        this.ui.show({
            machineName: TOUCH_SLOT.name,
            shownCents: session.balanceCents - (isSpinning ? (lastSpin?.payoutCents ?? 0) : 0),
            stakeChips: this.stakeNow,
            isSpinning,
            lastSpin: isSpinning ? null : lastSpin,
            freeSpins: isSpinning ? null : session.freeSpins,
            hint: "Place your bet and press Spin",
            canSpin: session.canSpin,
            isOutOfFunds: session.isOutOfFunds,
        });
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

/** The places on the reels that won something, as `reel row`. */
function winningPlaces({ lineWins, window, freeSpins, scatterPayoutCents }: SpinResult): ReadonlySet<string> {
    const places = lineWins.flatMap(({ line, count }) =>
        TOUCH_SLOT.lines[line].slice(0, count).map((row, reel) => `${reel} ${row}`),
    );
    if (freeSpins > 0 || scatterPayoutCents > 0) {
        window.forEach((symbols, reel) =>
            symbols.forEach((symbol, row) => symbol === TOUCH_SLOT.scatter?.symbol && places.push(`${reel} ${row}`)),
        );
    }
    return new Set(places);
}
