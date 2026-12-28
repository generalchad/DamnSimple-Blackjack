import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { STATION_KINDS } from "../casino/floor/StationKinds";
import type { TableSpot } from "../core/dice/DiceMotion";
import type { Toss } from "../core/dice/Toss";
import { areSameRules } from "../core/RuleOptions";
import { areSameBets, totalChips, totalPayoutCents } from "../core/SharedBets";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import type { GamePlace } from "../games/GameFiles";
import { addChip, CrapsSpot, removeChip, SlipStep } from "../games/craps/BetSlip";
import { CrapsRoll, CrapsSession, lastRollOf } from "../games/craps/CrapsRoll";
import type { CrapsBets } from "../games/craps/rules/CrapsBets";
import { CRAPS_ENGINE } from "../games/craps/rules/CrapsEngine";
import { CRAPS_RULES, CrapsRules } from "../games/craps/rules/CrapsRules";
import { describeCraps } from "../games/craps/rules/CrapsText";
import type { CrapsDice } from "../games/craps/rules/CrapsTableEngine";
import { SoloSharedBetSession } from "../games/SoloSharedBetSession";
import type { SharedBetViews } from "../multiplayer/Protocol";
import type { SharedBetSeatView } from "../multiplayer/SharedBetProtocol";
import { OnlineSharedBetSession } from "../online/OnlineSharedBetSession";
import { BET_CHIPS } from "../ui/BetChips";
import { CrapsPhase, CrapsView, nameOfBets, RollOutcome } from "../ui/CrapsMessages";
import { CrapsUI } from "../ui/CrapsUI";
import { ConfirmDialog } from "../ui/factories/DialogFactory";
import { openChangeableRules, openGameRules } from "../ui/GameRulesDialog";
import type { HudHost } from "../ui/HudHost";
import type { FeltShortcut } from "../ui/Shortcuts";
import type { TableMessage } from "../ui/StatusStrip";
import { companyOf, nameOfMate, TableCompany } from "../ui/TableCompany";
import { browserRandomInt } from "../utils/browserRandomInt";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import type { FloorSeat, StationScene } from "./StationScene";
import { frameFelt } from "./components/FeltFraming";
import { createFeltCamera, screenAspect } from "./components/FeltView";
import { zoneBeside } from "./components/FeltZoneLayout";
import { HandGrip } from "./components/HandGrip";
import { CRAPS_VIEW, CRAPS_ZONES, LANE } from "./craps/CrapsLayout";
import { CrapsTable } from "./craps/CrapsTable";
import { leanOverDice } from "./craps/DiceCamera";
import { chipsOnFelt } from "./craps/FeltChips";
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
/** How long the felt says why an online table did not do something. */
const NOTICE_SECONDS = 4;
/** How often the time that an online table still waits is written anew. */
const CLOCK_SECONDS = 0.25;
const FACES_BEFORE_FIRST_THROW: CrapsDice = [3, 4];
/** For dice that no hand threw, because their player took too long. */
const PLAIN_TOSS: Toss = { direction: 0, strength: 3 };
/** How fast, and how far from where the dice lie, somebody else's hand shakes them. */
const RATTLE = { turnsPerSecond: 3, reach: 0.22 };

/** Where the dice are, as this player sees it. */
type Hand =
    /** On the table. */
    "empty" | Extract<CrapsPhase, "holding" | "released" | "throwing">;

/** A Craps table on the casino floor, seen from straight above. It may be the player's own, or shared online. */
export class CrapsScene implements StationScene {
    private readonly kit: FloorKit;
    private readonly hud: HudHost;
    private readonly session: CrapsSession;
    private readonly table: CrapsTable;
    private readonly camera: UniversalCamera;
    private readonly ui: CrapsUI;
    private readonly seat: FloorSeat;
    private readonly grip: HandGrip;
    /** The way the camera faces when it looks straight down. */
    private readonly straightDown: number;
    private hand: Hand = "empty";
    /** Where the player let go of the dice. */
    private handSpot: TableSpot = DICE_HOME;
    /** How long somebody else has been shaking the dice, in seconds. Null while nobody is. */
    private rattle: number | null = null;
    private chip = BET_CHIPS[0].value;
    private spot: CrapsSpot = "pass";
    /** The last roll since the bets changed. It is settled and saved before the dice fly. */
    private lastRoll: { readonly outcome: RollOutcome; readonly roll: CrapsRoll } | null = null;
    /** How much longer the felt shows what the last roll paid. */
    private outcomeSeconds = 0;
    private refusal: CrapsView["refusal"] = null;
    private notice: string | null = null;
    private noticeSeconds = 0;
    private clockSeconds = 0;
    private shownRules: CrapsRules;
    private landedAt = Number.NEGATIVE_INFINITY;
    /** How far the player leans over the dice, from 0 to 1, and how much longer they stay there. */
    private lean = { share: 0, lookSeconds: 0 };
    private rules: { close(): void } | null = null;
    private shownMessage: TableMessage | null = null;

    constructor({ scene, hud, onOpenSettings, options: { floorSeat, onlineClient, onReturnToSolo } }: GamePlace) {
        if (floorSeat === undefined) {
            throw new Error("A Craps table stands only on the casino floor.");
        }
        this.seat = floorSeat;
        this.hud = hud;
        this.session =
            onlineClient === undefined
                ? new SoloSharedBetSession(CRAPS_ENGINE, new CasinoWalletStorage(), browserRandomInt)
                : new OnlineSharedBetSession(CRAPS_ENGINE, onlineClient.as<SharedBetViews>());
        this.shownRules = this.session.rules;
        this.kit = new FloorKit(scene);
        const { x, z, rotationY } = floorSeat.placement;
        this.kit.moveTo({ x, y: 0, z, rotationY });
        this.table = new CrapsTable(this.kit, this.session.rules, this.lastDice, {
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
            onReturnToSolo,
        );

        const frames = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, MAX_STEP_SECONDS));
        });
        const presses = scene.onPointerObservable.add(() => {
            if (this.hand === "throwing") {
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
        this.session.listen({
            onChange: () => this.followTable(),
            onRound: (toss, thrower) => this.playRound(toss, thrower),
            onRestore: () => this.restore(),
            onRefuse: (message) => this.takeRefusal(message),
        });
        this.recallRoll();
        this.frame();
        this.refresh();
    }

    private get lastDice(): CrapsDice {
        return this.session.state.lastRound?.dice ?? FACES_BEFORE_FIRST_THROW;
    }

    private get company(): TableCompany | null {
        const { online, seatId } = this.session;
        return online && companyOf(online, seatId);
    }

    private get phase(): CrapsPhase {
        const { hand, session } = this;
        if (hand !== "empty") {
            return hand;
        }
        return session.online === null || session.canBet ? "betting" : session.canThrow ? "shooting" : "waiting";
    }

    /** Says how the last roll went if nothing has changed since: the page may have closed while the dice flew. */
    private recallRoll(): void {
        const { online, undecidedBets } = this.session;
        const roll = lastRollOf(this.session);
        if (roll !== null && areSameBets(roll.bets, undecidedBets)) {
            this.lastRoll = { outcome: outcomeOf(roll, online === null ? "You" : null), roll };
            this.outcomeSeconds = OUTCOME_SECONDS;
        }
    }

    /** Shows an online table as it is now, when the player arrives or comes back to it. */
    private restore(): void {
        const { rules } = this.session;
        this.hand = "empty";
        this.grip.cancel();
        this.rattle = null;
        this.lastRoll = null;
        this.outcomeSeconds = 0;
        if (!areSameRules(CRAPS_RULES, rules, this.shownRules)) {
            this.showRules(rules);
        }
        this.table.dice.show(this.lastDice);
        this.recallRoll();
        this.refresh();
    }

    /** Something happened at an online table that is not a throw. */
    private followTable(): void {
        if (this.hand === "holding" && !this.session.canThrow) {
            this.grip.cancel();
        }
        this.refresh();
    }

    private takeRefusal(message: string | null): void {
        this.notice = message;
        this.noticeSeconds = NOTICE_SECONDS;
        if (this.hand === "released") {
            this.hand = "empty";
            this.table.dice.putBack();
        }
        this.refresh();
    }

    private showRules(rules: CrapsRules): void {
        this.shownRules = rules;
        this.table.showRules(rules);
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
        this.shakeForOthers(seconds);
        this.table.dice.update(seconds, !prefersReducedMotion());
        this.tellTime(seconds);
        if (this.hand === "throwing" && !this.table.dice.isFlying) {
            this.land();
        } else if (this.outcomeSeconds > 0) {
            this.outcomeSeconds -= seconds;
            if (this.outcomeSeconds <= 0) {
                this.refresh();
            }
        }
    }

    /** Rattles the dice while another player has them in their hand. */
    private shakeForOthers(seconds: number): void {
        const { online, seatId } = this.session;
        const isShaken =
            this.hand === "empty" && online?.thrower?.isHolding === true && online.thrower.seatId !== seatId;
        if (isShaken && !prefersReducedMotion()) {
            const angle = (this.rattle ?? 0) * RATTLE.turnsPerSecond * 2 * Math.PI;
            const spot = {
                x: DICE_HOME.x + Math.sin(angle) * RATTLE.reach,
                z: DICE_HOME.z + Math.sin(2 * angle) * RATTLE.reach * 0.5,
            };
            if (this.rattle === null) {
                this.table.dice.pickUp(spot);
            }
            this.table.dice.shake(spot, seconds * RATTLE.turnsPerSecond * 2 * Math.PI * RATTLE.reach);
            this.rattle = (this.rattle ?? 0) + seconds;
        } else if (this.rattle !== null) {
            this.rattle = null;
            this.table.dice.putBack();
        }
    }

    /** Keeps the time that an online table waits up to date, and takes down a notice that has been read. */
    private tellTime(seconds: number): void {
        const hadNotice = this.notice !== null;
        this.noticeSeconds -= seconds;
        if (this.noticeSeconds <= 0) {
            this.notice = null;
        }
        this.clockSeconds += seconds;
        const isClockDue = this.session.online !== null && this.clockSeconds >= CLOCK_SECONDS;
        if (isClockDue || (hadNotice && this.notice === null)) {
            this.clockSeconds = 0;
            this.refresh();
        }
    }

    private updateLean(seconds: number): void {
        const { share, lookSeconds } = this.lean;
        // While the player shakes, the camera holds still, or the hand would seem to move with it.
        if (this.hand === "holding" || this.hand === "released") {
            return;
        }
        if (this.hand === "throwing") {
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
                this.goOn();
                break;
            case "rules":
                this.openRules();
                break;
            case "leave":
                this.leaveTable(this.seat.onStandUp);
                break;
            case "openMap":
                this.seat.openMap((go) => this.leaveTable(go));
                break;
        }
    }

    /** Bets on a table in the page wait there for the player. At an online table, some of them play on. */
    private leaveTable(go: () => void): void {
        const { session } = this;
        const leave = (): void => {
            session.leave();
            go();
        };
        if (session.online === null || totalChips(session.betsToPlayOut) === 0) {
            leave();
            return;
        }
        this.seat.closeMap();
        ConfirmDialog.show(
            this.hud.root,
            {
                title: "Leave table?",
                message: `The dice still have to decide your ${nameOfBets(session.betsToPlayOut)}. You get any winnings, even after you leave.`,
                confirmLabel: "Leave Table",
                isDestructive: true,
            },
            leave,
        );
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
        const { state, rules, undecidedBets: bets, bettingFunds: funds } = this.session;
        const { point } = state;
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
            this.notice = null;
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
        if (!isOnLane || this.hand !== "empty" || this.isLatePress) {
            return false;
        }
        if (this.phase === "betting" && !this.session.hasBets) {
            this.refuse("noBets");
        }
        return this.session.canThrow;
    }

    private pickUpDice(hand: TableSpot): void {
        this.hand = "holding";
        this.refusal = null;
        this.notice = null;
        this.table.dice.pickUp(hand);
        this.session.pickUpDice();
        this.refresh();
    }

    private putDiceBack(): void {
        if (this.hand !== "holding" && this.hand !== "released") {
            // The dice are on their way already, or lie where the table has them.
            return;
        }
        this.hand = "empty";
        this.table.dice.putBack();
        this.session.putDiceBack();
        this.refresh();
    }

    /** What the big button does now. */
    private goOn(): void {
        const { session } = this;
        if (this.hand === "throwing") {
            this.land();
        } else if (this.isLatePress) {
            return;
        } else if (this.canCallRunner) {
            session.callRunner();
        } else if (session.canThrow) {
            // Like a hand would, it throws a little differently each time.
            this.throwDice({ direction: browserRandomInt(5) - 2, strength: 3 + browserRandomInt(2) }, DICE_HOME);
        } else {
            session.pressReady();
        }
    }

    private get canCallRunner(): boolean {
        const { isOutOfFunds, online } = this.session;
        return isOutOfFunds && online?.canCallRunner === true;
    }

    /** Who threw, as the player reads it. At a table of their own it is always them. */
    private nameOf(thrower: SharedBetSeatView | null): string | null {
        const { online, seatId } = this.session;
        if (online === null) {
            return "You";
        }
        return thrower && nameOfMate({ number: thrower.seatIndex + 1, isMe: thrower.seatId === seatId });
    }

    /** Lets the dice go. They fly as soon as the table says what they show, which it does at once in the page. */
    private throwDice(toss: Toss, spot: TableSpot): void {
        this.hand = "released";
        this.handSpot = spot;
        if (!this.session.throwDice(toss)) {
            this.putDiceBack();
        }
    }

    /** Shows a throw, whoever made it. The table is already the one after it. */
    private playRound(toss: Toss | null, thrower: SharedBetSeatView | null): void {
        const roll = lastRollOf(this.session);
        if (roll === null) {
            return;
        }
        const spot = this.hand === "released" ? this.handSpot : DICE_HOME;
        this.hand = "throwing";
        // The time to throw can run out with the dice still in the player's hand.
        this.grip.cancel();
        this.rattle = null;
        this.refusal = null;
        this.notice = null;
        this.lastRoll = { outcome: outcomeOf(roll, this.nameOf(thrower)), roll };
        this.outcomeSeconds = OUTCOME_SECONDS;
        this.table.dice.throw(planToss(roll.dice, toss ?? PLAIN_TOSS, spot, browserRandomInt));
        this.refresh();
        if (prefersReducedMotion()) {
            this.land();
        }
    }

    /** Shows how the roll went, now that the dice can be read. */
    private land(): void {
        this.hand = "empty";
        this.landedAt = performance.now();
        this.table.dice.land();
        this.refresh();
    }

    private openRules(): void {
        if (this.hand === "throwing") {
            this.land();
        }
        const { session } = this;
        const { name } = STATION_KINDS.craps;
        const onClose = (): void => {
            this.rules = null;
        };
        if (!session.canChangeRules) {
            this.rules = openGameRules(name, describeCraps(session.rules), onClose);
            return;
        }
        this.rules = openChangeableRules(
            name,
            describeCraps,
            {
                list: CRAPS_RULES,
                rules: session.rules,
                canChange: !session.hasBets,
                onChange: (rules) => {
                    if (session.changeRules(rules)) {
                        this.showRules(rules);
                        this.lastRoll = null;
                        this.outcomeSeconds = 0;
                        this.refresh();
                    }
                },
            },
            onClose,
        );
    }

    /** Shows the table and its player's funds as they are now, with nothing given away while the dice fly. */
    private refresh(): void {
        const { session, table, phase, lastRoll, company } = this;
        const { state, seatId, online } = session;
        const thrown = phase === "throwing" ? (lastRoll?.roll ?? null) : null;
        const isThrowing = thrown !== null;
        const results = lastRoll?.roll.results ?? {};
        const isOutcomeShown = this.outcomeSeconds > 0;
        const bets = thrown?.staked ?? session.undecidedBets;
        const point = isThrowing ? thrown.point : state.point;
        const everyonesBets = (isThrowing ? state.lastRound?.bets : null) ?? state.bets;
        const othersBets = Object.entries(everyonesBets).filter(([id]) => id !== seatId);

        if (online?.phase === "Throwing" && this.hand === "empty") {
            table.dice.comeHome(this.lastDice);
        }
        table.showPoint(point);
        table.bets.setOpen(phase === "betting");
        table.bets.choose(this.spot);
        table.bets.show(
            chipsOnFelt(
                bets,
                !isThrowing && isOutcomeShown ? results : {},
                othersBets.map(([, seatBets]) => seatBets),
            ),
        );
        table.showSeats(company?.mates ?? []);
        this.ui.show({
            phase,
            point,
            rules: session.rules,
            shownCents:
                online !== null && seatId === ""
                    ? null
                    : session.balanceCents - (isThrowing ? totalPayoutCents(results) : 0),
            bets,
            chip: this.chip,
            spot: this.spot,
            outcome: isThrowing ? null : (lastRoll?.outcome ?? null),
            isOutcomeShown,
            refusal: this.refusal,
            notice: this.notice,
            canAdd: "bets" in this.stepOf("add"),
            canClear: totalChips(bets) > totalChips(session.betsToPlayOut),
            canThrow: session.canThrow,
            isOutOfFunds: !isThrowing && seatId !== "" && session.isOutOfFunds,
            canCallRunner: !isThrowing && this.canCallRunner,
            company,
            connection: online?.connection,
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
        if (this.hand === "throwing") {
            this.land();
        }
        this.session.resetSoloFunds();
        this.refresh();
    }

    public dispose(): void {
        this.rules?.close();
        this.session.dispose();
        this.ui.dispose();
        this.kit.dispose();
    }
}

function outcomeOf({ dice, point, results }: CrapsRoll, thrower: string | null): RollOutcome {
    const decided = Object.values(results);
    return {
        thrower,
        dice,
        point,
        isDecided: decided.length > 0,
        netCents: decided.reduce(
            (sum, { payoutCents, keptCents, stakeCents }) => sum + payoutCents + keptCents - stakeCents,
            0,
        ),
    };
}
