import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { STATION_KINDS } from "../casino/floor/StationKinds";
import type { TableSpot } from "../core/dice/DiceMotion";
import type { Toss } from "../core/dice/Toss";
import { centsToChips } from "../core/Money";
import { totalChips } from "../core/SharedBets";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import type { GamePlace } from "../games/GameFiles";
import { addChip, CrapsSpot, oddsOn, removeChip, SlipStep } from "../games/craps/BetSlip";
import { CRAPS_BETS, CrapsBetResult, CrapsBets } from "../games/craps/rules/CrapsBets";
import { CRAPS_RULES } from "../games/craps/rules/CrapsRules";
import { describeCraps } from "../games/craps/rules/CrapsText";
import { SoloCrapsSession, SoloRoll } from "../games/craps/SoloCrapsSession";
import { BET_CHIPS } from "../ui/BetChips";
import type { CrapsPhase, CrapsView, RollOutcome } from "../ui/CrapsMessages";
import { CrapsUI } from "../ui/CrapsUI";
import { openChangeableRules } from "../ui/GameRulesDialog";
import type { FeltShortcut } from "../ui/Shortcuts";
import type { TableMessage } from "../ui/StatusStrip";
import { browserRandomInt } from "../utils/browserRandomInt";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import type { FloorSeat, StationScene } from "./StationScene";
import { frameFelt } from "./components/FeltFraming";
import { createFeltCamera, screenAspect } from "./components/FeltView";
import { zoneBeside, ZoneChips } from "./components/FeltZoneLayout";
import { HandGrip } from "./components/HandGrip";
import { CRAPS_VIEW, CRAPS_ZONES, LANE } from "./craps/CrapsLayout";
import { CrapsTable } from "./craps/CrapsTable";
import { leanOverDice } from "./craps/DiceCamera";
import { DICE_HOME, HAND_HEIGHT, planToss } from "./craps/DiceToss";
import { FloorKit } from "./floor/FloorKit";

/** The longest moment to show in one frame, so that a slow one does not skip a throw. */
const MAX_STEP_SECONDS = 0.1;
/** A press this soon after the dice land was meant to hurry them, and must not bet or throw again. */
const LATE_PRESS_MS = 500;
/** How long the felt shows what a roll paid. Any press goes on sooner. */
const OUTCOME_SECONDS = 2.6;
/** How long the player keeps looking at the dice after they land. */
const LOOK_SECONDS = 0.8;
const LEAN_IN_SECONDS = 0.55;
const LEAN_BACK_SECONDS = 0.7;

/** A Craps table on the casino floor, seen from straight above. */
export class CrapsScene implements StationScene {
    private readonly kit: FloorKit;
    private readonly session: SoloCrapsSession;
    private readonly table: CrapsTable;
    private readonly camera: UniversalCamera;
    private readonly ui: CrapsUI;
    private readonly seat: FloorSeat;
    private readonly grip: HandGrip;
    /** The way the camera faces when it looks straight down. */
    private readonly straightDown: number;
    private phase: CrapsPhase = "betting";
    private chip = BET_CHIPS[0].value;
    private spot: CrapsSpot = "pass";
    /** The bets that a roll under way was made with. The roll itself is settled and saved before the dice fly. */
    private betsThrown: CrapsBets = {};
    /** The last roll since the bets changed. */
    private lastRoll: { readonly outcome: RollOutcome; readonly results: SoloRoll["results"] } | null = null;
    /** How much longer the felt shows what the last roll paid. */
    private outcomeSeconds = 0;
    private refusal: CrapsView["refusal"] = null;
    private landedAt = Number.NEGATIVE_INFINITY;
    /** How far the player leans over the dice, from 0 to 1, and how much longer they stay there. */
    private lean = { share: 0, lookSeconds: 0 };
    private rules: { close(): void } | null = null;
    private shownMessage: TableMessage | null = null;

    constructor({ scene, hud, onOpenSettings, options: { floorSeat } }: GamePlace) {
        if (floorSeat === undefined) {
            throw new Error("A Craps table stands only on the casino floor.");
        }
        this.seat = floorSeat;
        this.session = new SoloCrapsSession(new CasinoWalletStorage(), browserRandomInt);
        this.kit = new FloorKit(scene);
        const { x, z, rotationY } = floorSeat.placement;
        this.kit.moveTo({ x, y: 0, z, rotationY });
        this.table = new CrapsTable(this.kit, this.session.rules, this.session.lastRoll?.dice ?? [3, 4], {
            onAdd: (zoneId) => this.runAt(zoneId as CrapsSpot, "add"),
            onRemove: (zoneId) => this.runAt(zoneId as CrapsSpot, "remove"),
            onPoint: (zoneId) => this.chooseSpot(zoneId as CrapsSpot),
        });
        this.camera = createFeltCamera(this.kit, "crapsCamera", this.table.felt);
        this.straightDown = this.camera.rotation.x;
        this.ui = new CrapsUI(
            hud,
            (command) => this.run(command),
            () => {
                this.grip.cancel();
                onOpenSettings();
            },
        );

        const frames = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, MAX_STEP_SECONDS));
        });
        const presses = scene.onPointerObservable.add(() => {
            if (this.phase === "throwing") {
                this.land();
            }
        }, PointerEventTypes.POINTERDOWN);
        this.kit.own({
            dispose: () => {
                scene.onBeforeRenderObservable.remove(frames);
                scene.onPointerObservable.remove(presses);
            },
        });
        this.grip = this.kit.own(
            new HandGrip(this.table.felt, HAND_HEIGHT, {
                canGrab: (spot) => this.canGrab(spot),
                onGrab: (spot) => this.pickUpDice(spot),
                onShake: (spot, distance) => this.table.dice.shake(spot, distance),
                onThrow: (toss, spot) => this.throwDice(toss, spot),
                onPutBack: () => this.putDiceBack(),
            }),
        );
        this.recallRoll();
        this.frame();
        this.refresh();
    }

    /** Says how the last roll went if nothing has changed since: the page may have closed while the dice flew. */
    private recallRoll(): void {
        const { lastRoll, undecidedBets } = this.session;
        if (lastRoll !== null && CRAPS_BETS.every((bet) => lastRoll.bets[bet] === undecidedBets[bet])) {
            this.lastRoll = { outcome: outcomeOf(lastRoll), results: lastRoll.results };
            this.outcomeSeconds = OUTCOME_SECONDS;
        }
    }

    /** Keeps the whole felt in view above the buttons, or leans over the dice. */
    private frame(): void {
        const covered = this.ui.coveredShare;
        const frame = frameFelt(CRAPS_VIEW, screenAspect(this.kit), covered);
        const { x, y, z, tilt } = leanOverDice(frame, covered, this.lean.share);
        this.camera.fov = frame.fieldOfView;
        this.camera.position.set(x, y, z);
        this.camera.rotation.x = this.straightDown - tilt;
    }

    private update(seconds: number): void {
        this.updateLean(seconds);
        this.frame();
        this.table.dice.update(seconds, !prefersReducedMotion());
        if (this.phase === "throwing" && !this.table.dice.isFlying) {
            this.land();
        } else if (this.outcomeSeconds > 0) {
            this.outcomeSeconds -= seconds;
            if (this.outcomeSeconds <= 0) {
                this.refresh();
            }
        }
    }

    private updateLean(seconds: number): void {
        const { share, lookSeconds } = this.lean;
        // While the player shakes, the camera holds still, or the hand would seem to move with it.
        if (this.phase === "holding") {
            return;
        }
        if (this.phase === "throwing") {
            this.lean = { share: Math.min(1, share + seconds / LEAN_IN_SECONDS), lookSeconds: LOOK_SECONDS };
        } else if (lookSeconds > 0) {
            this.lean = { share, lookSeconds: lookSeconds - seconds };
        } else if (share > 0) {
            this.lean = { share: Math.max(0, share - seconds / LEAN_BACK_SECONDS), lookSeconds: 0 };
        }
    }

    private run(command: FeltShortcut): void {
        this.grip.cancel();
        switch (command.action) {
            case "pickChip":
                this.chip = BET_CHIPS[command.chip].value;
                this.refresh();
                break;
            case "move": {
                const from = CRAPS_ZONES.find(({ id }) => id === this.spot)!;
                this.chooseSpot(zoneBeside(CRAPS_ZONES, from, command.right, command.up).id as CrapsSpot);
                break;
            }
            case "add":
            case "remove":
                this.changeBet(command.action);
                break;
            case "clear":
                this.takeBetsDown();
                break;
            case "play":
                this.rollOrHurry();
                break;
            case "rules":
                this.openRules();
                break;
            case "leave":
                this.seat.onStandUp();
                break;
            case "openMap":
                // Every bet on the felt is saved, and waits there for the player.
                this.seat.openMap((go) => go());
                break;
        }
    }

    private runAt(spot: CrapsSpot, action: "add" | "remove"): void {
        this.chooseSpot(spot);
        this.changeBet(action);
    }

    private chooseSpot(spot: CrapsSpot): void {
        if (spot !== this.spot) {
            this.spot = spot;
            this.refusal = null;
            this.refresh();
        }
    }

    private get isLatePress(): boolean {
        return performance.now() - this.landedAt < LATE_PRESS_MS;
    }

    private stepOf(action: "add" | "remove"): SlipStep {
        const { point, rules, undecidedBets: bets, bettingFunds: funds } = this.session;
        return action === "add"
            ? addChip(bets, this.spot, this.chip, { point, rules, funds })
            : removeChip(bets, this.spot, this.chip, point);
    }

    private changeBet(action: "add" | "remove"): void {
        if (this.phase !== "betting" || this.isLatePress) {
            return;
        }
        const step = this.stepOf(action);
        if ("refusal" in step) {
            this.refuse(step.refusal);
        } else {
            this.takeBets(step.bets);
        }
    }

    private takeBetsDown(): void {
        this.takeBets(this.session.betsToPlayOut);
    }

    /** Puts these bets on the felt. They are paid for and saved at once. */
    private takeBets(bets: CrapsBets): void {
        if (this.session.placeBets(bets)) {
            this.refusal = null;
            this.lastRoll = null;
            this.outcomeSeconds = 0;
            this.refresh();
        }
    }

    private refuse(refusal: CrapsView["refusal"]): void {
        this.refusal = refusal;
        this.refresh();
    }

    private canGrab({ x, z }: TableSpot): boolean {
        const isOnLane = Math.abs(x - LANE.x) <= LANE.width / 2 && Math.abs(z - LANE.z) <= LANE.depth / 2;
        if (!isOnLane || this.phase !== "betting" || this.isLatePress) {
            return false;
        }
        if (totalChips(this.session.undecidedBets) === 0) {
            this.refuse("noBets");
            return false;
        }
        return true;
    }

    private pickUpDice(hand: TableSpot): void {
        this.phase = "holding";
        this.refusal = null;
        this.table.dice.pickUp(hand);
        this.refresh();
    }

    private putDiceBack(): void {
        this.phase = "betting";
        this.table.dice.putBack();
        this.refresh();
    }

    private rollOrHurry(): void {
        if (this.phase === "throwing") {
            this.land();
        } else if (!this.isLatePress) {
            // Like a hand would, it throws a little differently each time.
            this.throwDice({ direction: browserRandomInt(5) - 2, strength: 3 + browserRandomInt(2) }, DICE_HOME);
        }
    }

    private throwDice(toss: Toss, hand: TableSpot): void {
        const bets = this.session.undecidedBets;
        const roll = this.session.roll(bets);
        if (roll === null) {
            this.putDiceBack();
            return;
        }
        this.phase = "throwing";
        this.betsThrown = bets;
        this.refusal = null;
        this.lastRoll = { outcome: outcomeOf(roll), results: roll.results };
        this.outcomeSeconds = OUTCOME_SECONDS;
        this.table.dice.throw(planToss(roll.dice, toss, hand, browserRandomInt));
        this.refresh();
        if (prefersReducedMotion()) {
            this.land();
        }
    }

    /** Shows how the roll went, now that the dice can be read. */
    private land(): void {
        this.phase = "betting";
        this.landedAt = performance.now();
        this.table.dice.land();
        this.refresh();
    }

    private openRules(): void {
        if (this.phase === "throwing") {
            this.land();
        }
        const { session } = this;
        this.rules = openChangeableRules(
            STATION_KINDS.craps.name,
            describeCraps,
            {
                list: CRAPS_RULES,
                rules: session.rules,
                canChange: totalChips(session.undecidedBets) === 0,
                onChange: (rules) => {
                    if (session.changeRules(rules)) {
                        this.table.showRules(rules);
                        this.lastRoll = null;
                        this.outcomeSeconds = 0;
                        this.refresh();
                    }
                },
            },
            () => (this.rules = null),
        );
    }

    /** Shows the table and its player's funds as they are now, with nothing given away while the dice fly. */
    private refresh(): void {
        const { session, table, phase, lastRoll } = this;
        const isThrowing = phase === "throwing";
        const results = lastRoll?.results ?? {};
        const isOutcomeShown = this.outcomeSeconds > 0;
        const bets = isThrowing ? this.betsThrown : session.undecidedBets;
        const point = isThrowing ? (lastRoll?.outcome.point ?? null) : session.point;

        table.showPoint(point);
        table.bets.setOpen(phase === "betting");
        table.bets.choose(this.spot);
        table.bets.show(chipsOnFelt(bets, !isThrowing && isOutcomeShown ? results : {}));
        this.ui.show({
            phase,
            point,
            rules: session.rules,
            shownCents: session.balanceCents - (isThrowing ? paidCents(results) : 0),
            bets,
            chip: this.chip,
            spot: this.spot,
            outcome: isThrowing ? null : (lastRoll?.outcome ?? null),
            isOutcomeShown,
            refusal: this.refusal,
            canAdd: "bets" in this.stepOf("add"),
            canClear: totalChips(bets) > totalChips(session.betsToPlayOut),
            isOutOfFunds: !isThrowing && session.isOutOfFunds,
        });
        this.showMessage();
    }

    private showMessage(): void {
        const { message } = this.ui;
        if (message !== null && message.text !== this.shownMessage?.text) {
            this.shownMessage = message;
            this.table.showMessage(message.text, message.tone === "win");
        }
    }

    public getCamera(): UniversalCamera {
        return this.camera;
    }

    /** The Rules button beside Roll has them all. */
    public getHouseRules(): null {
        return null;
    }

    public setCurrencySign(sign: string): void {
        this.ui.setCurrencySign(sign);
        this.showMessage();
    }

    public applyGraphicsQualitySetting(): void {
        // Nothing on this table comes in more than one quality.
    }

    public resetSoloFunds(): void {
        if (this.phase === "throwing") {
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

function paidCents(results: SoloRoll["results"]): number {
    return Object.values(results).reduce((sum, { payoutCents }) => sum + payoutCents, 0);
}

function outcomeOf({ dice, point, results }: SoloRoll): RollOutcome {
    const decided = Object.values(results);
    return {
        dice,
        point,
        isDecided: decided.length > 0,
        netCents: decided.reduce(
            (sum, { payoutCents, keptCents, stakeCents }) => sum + payoutCents + keptCents - stakeCents,
            0,
        ),
    };
}

/** @param results What the last roll paid, for as long as the felt shows it. Lost chips are gone from the felt. */
function chipsOnFelt(bets: CrapsBets, results: SoloRoll["results"]): Record<string, ZoneChips> {
    const chips = CRAPS_ZONES.map(({ id }): [string, ZoneChips] => {
        const odds = oddsOn(id);
        const [own, behind] = [results[id], odds === null ? undefined : results[odds]];
        return [
            id,
            {
                stake: (bets[id] ?? 0) + returnedChips(own),
                backing: odds === null ? 0 : (bets[odds] ?? 0) + returnedChips(behind),
                winnings: wonChips(own) + wonChips(behind),
            },
        ];
    });
    return Object.fromEntries(chips.filter(([, { stake, backing = 0, winnings }]) => stake + backing + winnings > 0));
}

/** The stake that a bet which is over gives back. */
function returnedChips(result: CrapsBetResult | undefined): number {
    return result === undefined || result.payoutCents === 0 ? 0 : centsToChips(result.stakeCents - result.keptCents);
}

function wonChips(result: CrapsBetResult | undefined): number {
    return result === undefined || result.payoutCents === 0
        ? 0
        : centsToChips(result.payoutCents + result.keptCents - result.stakeCents);
}
