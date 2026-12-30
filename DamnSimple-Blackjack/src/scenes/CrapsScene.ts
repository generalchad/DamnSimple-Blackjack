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
import { createFeltCamera, screenAspect } from "./components/FeltView";
import { zoneAt, zoneBeside } from "./components/FeltZoneLayout";
import { HandGrip, HandWay } from "./components/HandGrip";
import { createSeededRandom } from "./components/SeededRandom";
import { CrapsEyes, CrapsFocus } from "./craps/CrapsEyes";
import { CRAPS_ZONES, DICE_BOX } from "./craps/CrapsLayout";
import { CRAPS_PLACES, onFelt, placeOf } from "./craps/CrapsPlaces";
import { CrapsPlayers } from "./craps/CrapsPlayers";
import { CrapsTable } from "./craps/CrapsTable";
import { DiceToss, planToss } from "./craps/DiceToss";
import { chipsOnFelt } from "./craps/FeltChips";
import { FloorKit } from "./floor/FloorKit";

/** The longest moment to show in one frame, so that a slow one does not skip a throw. */
const MAX_STEP_SECONDS = 0.1;
/** A press this soon after the dice land was meant to hurry them, and must not bet or throw again. */
const LATE_PRESS_MS = 500;
/** How long the felt shows what a roll paid. Any press goes on sooner. */
const OUTCOME_SECONDS = 2.6;
/** How long the player keeps looking at the dice after they land. The dice go back to the next player after that. */
const LOOK_SECONDS = 1.3;
/** In the last part of a throw, this many seconds long, the eyes go to where the dice stop. */
const SEE_IT_COMING_SECONDS = 0.55;
/** How long the felt says why an online table did not do something. */
const NOTICE_SECONDS = 4;
/** How often the time that an online table still waits is written anew. */
const CLOCK_SECONDS = 0.25;
const FACES_BEFORE_FIRST_THROW: CrapsDice = [3, 4];
/** For dice that no hand threw, because their player took too long. */
const PLAIN_TOSS: Toss = { direction: 0, strength: 3 };
/** How fast somebody else's hand shakes the dice, how far in metres, and how far that is for the dice in it. */
const RATTLE = { turnsPerSecond: 3, right: 0.045, away: 0.03, unitsPerSecond: 5 };
/** How far the hand over the table goes, in metres, for each unit of the player's own on the screen. */
const HAND_GAIN = 0.11;
/** The place of a player who is alone at the table, or whose seat the server has not named yet. */
const FIRST_PLACE = 0;

/** A throw that is waiting for the hand to pick up the dice, or in the air. */
interface Flight {
    readonly place: number;
    readonly toss: DiceToss;
    readonly dice: CrapsDice;
    hasLeft: boolean;
    /** Until the dice stop. */
    secondsLeft: number;
}

/** Where the dice are, as this player sees it. */
type Hand =
    /** On the table. */
    "empty" | Extract<CrapsPhase, "holding" | "released" | "throwing">;

/**
 * A Craps table on the casino floor, which its players stand round. It may be the player's own, or shared online. The
 * one who has the dice picks them up, shakes them and throws them with the hand of their figure.
 */
export class CrapsScene implements StationScene {
    private readonly kit: FloorKit;
    private readonly hud: HudHost;
    private readonly session: CrapsSession;
    private readonly table: CrapsTable;
    private readonly camera: UniversalCamera;
    private readonly ui: CrapsUI;
    private readonly seat: FloorSeat;
    private readonly grip: HandGrip;
    private readonly players: CrapsPlayers;
    private readonly eyes: CrapsEyes;
    private hand: Hand = "empty";
    /** How far the hand that has the dice has moved in all, in units of the player's own. */
    private shaken = 0;
    /** The other player whose hand shakes the dice, and for how long. Null while nobody else does. */
    private rattle: { readonly place: number; seconds: number } | null = null;
    private flight: Flight | null = null;
    /** How much longer the player looks at the dice that have landed. */
    private lookSeconds = 0;
    /** Everybody at the table, as one text that changes when they do. */
    private gathered = "";
    private othersChips: Readonly<Record<string, number>> = {};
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
        this.players = new CrapsPlayers(this.kit, prefersReducedMotion);
        this.eyes = this.kit.own(new CrapsEyes(this.camera, prefersReducedMotion));
        this.ui = new CrapsUI(
            hud,
            (command) => this.run(command),
            () => {
                this.grip.cancel();
                onOpenSettings();
            },
            this.eyes.table,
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
            new HandGrip(this.table.felt, {
                canGrab: (spot) => this.canGrab(spot),
                onGrab: () => this.pickUpDice(),
                onShake: (way, distance) => this.shake(way, distance),
                onThrow: (toss) => this.throwDice(toss),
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
        this.gather();
        this.table.dice.show(this.diceHome, this.lastDice);
        this.frame(0);
        this.refresh();
    }

    private placeOfSeat(seatId: string): number {
        const seat = this.session.online?.seats.find((mate) => mate.seatId === seatId);
        return seat === undefined ? FIRST_PLACE : placeOf(seat.seatIndex);
    }

    /** Where the player stands. */
    private get place(): number {
        return this.placeOfSeat(this.session.seatId);
    }

    /** Where the one stands who has the dice, or has them next. */
    private get throwerPlace(): number {
        const { online } = this.session;
        const thrower = online?.thrower ?? null;
        return thrower === null ? this.place : this.placeOfSeat(thrower.seatId);
    }

    private get diceHome(): TableSpot {
        return CRAPS_PLACES[this.throwerPlace].diceHome;
    }

    /** Has everybody stand where their seat is. */
    private gather(): void {
        const { online } = this.session;
        const others = (online?.seats ?? []).map(({ seatIndex }) => ({ place: placeOf(seatIndex), seat: seatIndex }));
        const players = [
            { place: this.place, seat: 0, isMe: true },
            ...others.filter(({ place }) => place !== this.place).map((other) => ({ ...other, isMe: false })),
        ];
        const key = players.map(({ place }) => place).join();
        if (key !== this.gathered) {
            this.gathered = key;
            this.players.gather(players);
        }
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
        this.emptyHands();
        this.lookSeconds = 0;
        this.lastRoll = null;
        this.outcomeSeconds = 0;
        if (!areSameRules(CRAPS_RULES, rules, this.shownRules)) {
            this.showRules(rules);
        }
        this.gather();
        this.othersChips = chipsOfOthers(this.session);
        this.table.dice.show(this.diceHome, this.lastDice);
        this.recallRoll();
        this.refresh();
    }

    /** Something happened at an online table that is not a throw. */
    private followTable(): void {
        if (this.hand === "holding" && !this.session.canThrow) {
            this.grip.cancel();
        }
        this.gather();
        this.showOthersBet();
        this.refresh();
    }

    /** Has the others put down chips and take them back with their own hands. */
    private showOthersBet(): void {
        const chips = chipsOfOthers(this.session);
        const { online } = this.session;
        for (const key of new Set([...Object.keys(chips), ...Object.keys(this.othersChips)])) {
            const [seatId, spot] = key.split(" ");
            const [now, before] = [chips[key] ?? 0, this.othersChips[key] ?? 0];
            const seat = online?.seats.find((mate) => mate.seatId === seatId);
            const zone = CRAPS_ZONES.find(({ id }) => id === spot);
            // After a roll, chips come and go without anybody's hand.
            if (now !== before && seat !== undefined && zone !== undefined && this.hand !== "throwing") {
                this.players.act(placeOf(seat.seatIndex), now > before ? "place" : "take", zone);
            }
        }
        this.othersChips = chips;
    }

    /** Has nobody hold the dice any more, and no throw go on. */
    private emptyHands(): void {
        this.flight = null;
        this.rattle = null;
        CRAPS_PLACES.forEach((_, place) => this.players.armAt(place)?.putBack());
    }

    private takeRefusal(message: string | null): void {
        this.notice = message;
        this.noticeSeconds = NOTICE_SECONDS;
        if (this.hand === "released") {
            this.hand = "empty";
            this.layDown(this.place);
        }
        this.refresh();
    }

    private showRules(rules: CrapsRules): void {
        this.shownRules = rules;
        this.table.showRules(rules);
    }

    /** Lays the dice down before somebody who had them in their hand. */
    private layDown(place: number): void {
        this.players.armAt(place)?.putBack();
        this.table.dice.goTo(CRAPS_PLACES[place].diceHome);
    }

    /** What the player's eyes follow now. */
    private get focus(): CrapsFocus {
        const { flight, table } = this;
        if (this.hand === "holding" || this.hand === "released") {
            return { on: "throw" };
        }
        if (this.hand === "throwing") {
            return flight?.hasLeft === true && flight.secondsLeft < SEE_IT_COMING_SECONDS
                ? { on: "dice", dice: table.dice.restingPlaces }
                : { on: "throw" };
        }
        return this.lookSeconds > 0 ? { on: "dice", dice: table.dice.restingPlaces } : { on: "bets" };
    }

    /** Has the player see all the bets above the buttons, or the dice. */
    private frame(seconds: number): void {
        const { players, place, focus } = this;
        const isMine = this.hand === "holding" || this.hand === "released" || this.flight?.place === place;
        this.eyes.step(seconds, {
            focus,
            isMine,
            eyes: { atTable: players.eyesAt(place, false), atEnd: players.eyesAt(place, true) },
            hand: onFelt(CRAPS_PLACES[place].hold),
            aspect: screenAspect(this.kit),
            coveredShare: this.ui.coveredShare,
        });
        const isWatching = this.hand === "throwing" || this.lookSeconds > 0;
        players.step(seconds, isWatching ? this.table.dice.restingPlaces[0] : null, this.eyes.isInOwnHead);
    }

    private update(seconds: number): void {
        this.shakeForOthers(seconds);
        this.followHand(seconds);
        this.table.dice.update(seconds, !prefersReducedMotion());
        this.frame(seconds);
        this.tellTime(seconds);
        this.sendDiceBack(seconds);
        if (this.hand === "throwing" && this.flight?.hasLeft === true && !this.table.dice.isFlying) {
            this.land();
        } else if (this.outcomeSeconds > 0) {
            this.outcomeSeconds -= seconds;
            if (this.outcomeSeconds <= 0) {
                this.refresh();
            }
        }
    }

    /** Has another player's hand take the dice and shake them, for as long as the table says that it does. */
    private shakeForOthers(seconds: number): void {
        const { online, seatId } = this.session;
        const thrower = online?.thrower ?? null;
        const isShaken = this.hand === "empty" && thrower?.isHolding === true && thrower.seatId !== seatId;
        if (!isShaken || prefersReducedMotion()) {
            if (this.rattle !== null && this.hand === "empty") {
                this.layDown(this.rattle.place);
            }
            this.rattle = null;
            return;
        }
        const place = this.placeOfSeat(thrower.seatId);
        if (this.rattle?.place !== place) {
            this.takeDice(place);
            this.rattle = { place, seconds: 0 };
        }
        this.rattle.seconds += seconds;
        const angle = this.rattle.seconds * RATTLE.turnsPerSecond * 2 * Math.PI;
        this.shaken += seconds * RATTLE.unitsPerSecond;
        this.players.armAt(place)?.move({
            right: Math.sin(angle) * RATTLE.right,
            away: Math.sin(2 * angle) * RATTLE.away,
        });
    }

    /** Has somebody's hand go for the dice. */
    private takeDice(place: number): void {
        this.shaken = 0;
        this.lookSeconds = 0;
        this.flight = null;
        this.table.dice.goTo(CRAPS_PLACES[place].diceHome);
        this.players.armAt(place)?.pickUp();
    }

    /** Has the dice go with the hand that holds them, and leave it when it throws. */
    private followHand(seconds: number): void {
        const { flight, table } = this;
        const place = flight?.place ?? this.rattle?.place ?? this.place;
        const arm = this.players.armAt(place);
        if (arm?.hasDice === true) {
            table.dice.hold(onFelt(arm.dicePoint), this.shaken, arm.acrossPalm);
        }
        if (flight === null) {
            return;
        }
        if (flight.hasLeft) {
            flight.secondsLeft -= seconds;
        } else if (arm === null || arm.isReady) {
            flight.hasLeft = true;
            table.dice.throw(flight.toss, flight.dice);
            arm?.throw();
        }
    }

    /** Has the dice wait for the next player, once everybody has read them. */
    private sendDiceBack(seconds: number): void {
        if (this.lookSeconds > 0 && this.hand === "empty") {
            this.lookSeconds -= seconds;
            if (this.lookSeconds <= 0) {
                this.table.dice.goTo(this.diceHome);
            }
        }
    }

    /** Has the player look at the bets again, after dice that have landed. */
    private stopLooking(): void {
        if (this.lookSeconds > 0) {
            this.lookSeconds = 0;
            this.table.dice.goTo(this.diceHome);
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
        if (this.lookSeconds > 0) {
            // The player is still looking at the dice, so the press only brings the bets back.
            this.stopLooking();
            return;
        }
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
        this.stopLooking();
        const step = this.stepOf(action);
        if ("refusal" in step) {
            this.refuse(step.refusal);
        } else {
            this.takeBets(step.bets);
            this.players.act(
                this.place,
                action === "add" ? "place" : "take",
                CRAPS_ZONES.find(({ id }) => id === this.spot)!,
            );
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
        const { x: homeX, z: homeZ } = this.diceHome;
        const isOnDice = Math.abs(x - homeX) <= DICE_BOX.width / 2 && Math.abs(z - homeZ) <= DICE_BOX.depth / 2;
        if (!isOnDice || this.hand !== "empty" || this.isLatePress) {
            return false;
        }
        if (this.phase === "betting" && !this.session.hasBets && zoneAt(CRAPS_ZONES, x, z) === null) {
            this.refuse("noBets");
        }
        return this.session.canThrow;
    }

    private pickUpDice(): void {
        this.hand = "holding";
        this.refusal = null;
        this.notice = null;
        this.eyes.table.stopLooking();
        this.takeDice(this.place);
        this.session.pickUpDice();
        this.refresh();
    }

    private shake({ right, away }: HandWay, distance: number): void {
        this.shaken += distance;
        this.players.armAt(this.place)?.move({ right: right * HAND_GAIN, away: away * HAND_GAIN });
    }

    private putDiceBack(): void {
        if (this.hand !== "holding" && this.hand !== "released") {
            // The dice are on their way already, or lie where the table has them.
            return;
        }
        this.hand = "empty";
        this.layDown(this.place);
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
            this.throwDice({ direction: browserRandomInt(5) - 2, strength: 3 + browserRandomInt(2) });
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
    private throwDice(toss: Toss): void {
        this.hand = "released";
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
        const place = thrower === null ? this.throwerPlace : placeOf(thrower.seatIndex);
        this.hand = "throwing";
        // The time to throw can run out with the dice still in the player's hand.
        this.grip.cancel();
        this.rattle = null;
        this.lookSeconds = 0;
        this.refusal = null;
        this.notice = null;
        this.lastRoll = { outcome: outcomeOf(roll, this.nameOf(thrower)), roll };
        this.outcomeSeconds = OUTCOME_SECONDS;
        this.startFlight(place, roll.dice, toss ?? PLAIN_TOSS);
        this.refresh();
        if (prefersReducedMotion()) {
            this.land();
        }
    }

    /**
     * Has the hand of the one who threw let go of the dice, as soon as it has them. The same throw looks the same on
     * every screen.
     */
    private startFlight(place: number, dice: CrapsDice, toss: Toss): void {
        const { direction, strength } = toss;
        const random = createSeededRandom(dice[0] + 7 * (dice[1] + 7 * (strength + 7 * (direction + 7))));
        const plan = planToss(dice, toss, onFelt(CRAPS_PLACES[place].hold), (max) => Math.floor(random() * max));
        const arm = this.players.armAt(place);
        if (arm?.isHolding === false) {
            this.takeDice(place);
        }
        this.flight = { place, toss: plan, dice, hasLeft: false, secondsLeft: plan.seconds };
    }

    /** Shows how the roll went, now that the dice can be read. */
    private land(): void {
        const { flight, table } = this;
        this.hand = "empty";
        this.landedAt = performance.now();
        if (flight?.hasLeft === false) {
            // Somebody was in too much of a hurry to wait for the hand.
            flight.hasLeft = true;
            table.dice.throw(flight.toss, flight.dice);
            this.players.armAt(flight.place)?.throw();
        }
        this.lookSeconds = LOOK_SECONDS;
        table.dice.land();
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

        if (online?.phase === "Throwing" && this.hand === "empty" && this.rattle === null) {
            table.dice.goTo(this.diceHome);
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

/** What everybody else has bet, by who they are and which spot it is on. */
function chipsOfOthers({ state, seatId }: CrapsSession): Record<string, number> {
    return Object.fromEntries(
        Object.entries(state.bets)
            .filter(([id]) => id !== seatId)
            .flatMap(([id, bets]) => Object.entries(bets).map(([spot, chips]) => [`${id} ${spot}`, chips ?? 0])),
    );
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
