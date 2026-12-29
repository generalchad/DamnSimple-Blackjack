import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { ShownMove } from "../../games/MatchSession";
import { choosePoolMove } from "../../games/pool/rules/PoolComputer";
import { PoolRules, tableFor } from "../../games/pool/rules/PoolRules";
import { BallPlaces, MOST_SPIN, startShot } from "../../games/pool/rules/PoolShot";
import { ballsOn, canPlaceCueBall, mustCall, PoolMove, PoolState, withCueBall } from "../../games/pool/rules/PoolState";
import type { PoolTable } from "../../games/pool/rules/PoolTable";
import { describeTask } from "../../games/pool/rules/PoolText";
import type { BoardCommand, BoardControls, ScreenCover } from "../../ui/MatchView";
import type { KeyPress } from "../../ui/Shortcuts";
import { Theme } from "../../ui/Theme";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { AimLine } from "../cues/AimLine";
import { CueBody, writeBody } from "../cues/CueBody";
import { CameraSight, CueCamera } from "../cues/CueCamera";
import { arrivalPlace, CueCompany } from "../cues/CueCompany";
import { downSight, Sight, standingSight } from "../cues/CueEyes";
import { CueHands, HandHold } from "../cues/CueHands";
import { CuePlayer } from "../cues/CuePlayer";
import { CueTable, minus, stanceFor, unitOf } from "../cues/CueStance";
import { CueStrike } from "../cues/CueStrike";
import { CueStroke } from "../cues/CueStroke";
import type { FigureShot } from "../cues/FigurePose";
import { distanceToEdge, findFirstHit, RoundThing } from "../cues/FirstHit";
import { SoftShadows } from "../cues/SoftShadows";
import { awayFrom } from "../cues/TableWalk";
import { FloorKit, toScene } from "../floor/FloorKit";
import { createTableMaterials, FELT_HEIGHT } from "../floor/RoundEndedTable";
import { screenAspect } from "../components/FeltView";
import { BoardStand } from "../matches/BoardStand";
import type { BoardCompany, BoardHooks, BoardPerson, MatchBoard } from "../matches/MatchBoard";
import { PoolBalls } from "./PoolBalls";
import { cueTableOf, RAIL_WIDTH } from "./PoolTableEdge";
import { buildPoolTable } from "./PoolTableModel";

/** The table goes on standing still for a moment after the last ball stops. */
const REST_SECONDS = 0.25;
/** Where on the ball the farthest spin strikes, as a share of its radius. */
const SPIN_REACH = 0.5;
/** How near a press has to be to a ball, a pocket or the cue, in metres. */
const BALL_REACH = 0.07;
const POCKET_REACH = 0.13;
const CUE_REACH = 0.055;
/** How far one press of a key turns the cue, in radians, and how much it changes the power. */
const FINE_TURN = 0.0015;
const FAST_TURN = 0.012;
const FAST_POWER = 4;
const HARDEST = 100;
const USUAL_POWER = { shot: 35, break: 90 };
/** How tall the view is, in radians, for somebody on their feet and somebody down over the cue. */
const FIELD_OF_VIEW = { standing: 1, down: 0.85 };
/** Half of the narrowest view from side to side, for a phone held upright. */
const NARROWEST = { standing: 0.36, down: 0.32 };
/** Near enough to the player's own head to be inside it, in scene units. */
const IN_HEAD = 1.4;

/** The shadow under a ball is larger than the ball, by this much, because the lamp is not a point. */
const BALL_SHADOW = { height: 0.0022, size: 1.55 };
const MOST_BALLS = 16;

/** A shot on its way over the table. */
interface ShownShot {
    readonly seatId: string;
    readonly move: PoolMove;
    /** Where the balls lay when the cue met the first of them. */
    readonly balls: BallPlaces;
    readonly run: ReturnType<typeof startShot>;
    readonly strike: CueStrike;
    /** The match after it, or null for the player's own shot until the table has said yes to it. */
    after: PoolState | null;
    /** Whether the table has been asked, for the player's own shot. */
    isSent: boolean;
    restSeconds: number;
}

/** A pool table with its balls, and the people who walk round it, for every game that is played on one. */
export class PoolBoard implements MatchBoard<PoolState, PoolMove, PoolRules> {
    public readonly company: BoardCompany<PoolState, PoolMove>;
    private readonly stand: BoardStand;
    private readonly models = new Map<PoolTable, readonly Mesh[]>();
    private readonly materials;
    private readonly line: AimLine;
    private readonly pocketRing: Mesh;
    private readonly shadows: SoftShadows;
    private readonly people: CueCompany;
    private readonly player: CuePlayer;
    private readonly hands: CueHands;
    private readonly eyes: CueCamera;
    private readonly stroke = new CueStroke();
    private balls: { readonly set: PoolBalls; readonly game: PoolRules["game"] } | null = null;
    private state: PoolState | null = null;
    private rules: PoolRules | null = null;
    private cueTable: CueTable | null = null;
    private shot: ShownShot | null = null;
    private isOpen = false;
    /** Where the cue ball was put by whoever may move it. */
    private place: FlatVector | null = null;
    /** The player's choices for the shot that they are about to make. */
    private pocket: number | null = null;
    private spin = { right: 0, up: 0 };
    private power = USUAL_POWER.shot;
    private isGripping = false;
    /** Whether the player has picked a place to shoot from, or still has to be shown one. */
    private hasPlace = false;
    /** Whether they go down over the cue as soon as they get there. */
    private isLeaningNext = false;
    private hasShot = false;
    private isAbove = false;
    private isOutside = false;
    private isSeated = false;
    /** The state that the computer has its next shot for. */
    private plannedFor: PoolState | null = null;
    private lastControls = "";

    constructor(
        private readonly kit: FloorKit,
        private readonly hooks: BoardHooks<PoolMove>,
    ) {
        this.materials = createTableMaterials(kit);
        this.stand = new BoardStand(kit, "pool", FELT_HEIGHT);
        this.line = kit.own(new AimLine(this.stand.surface));
        this.pocketRing = kit.own(
            MeshBuilder.CreateTorus("calledPocket", { diameter: 1, thickness: 0.09, tessellation: 40 }, kit.scene),
        );
        this.pocketRing.parent = this.stand.surface;
        this.pocketRing.isPickable = false;
        this.pocketRing.material = kit.material("calledPocket", { color: Theme.color.neon, glow: 1 });
        this.pocketRing.setEnabled(false);
        this.shadows = new SoftShadows(kit, this.stand.surface, BALL_SHADOW.height, MOST_BALLS);
        this.people = new CueCompany(kit, FELT_HEIGHT, prefersReducedMotion, () => this.lightUp());
        this.player = new CuePlayer({ halfLength: 1, halfWidth: 1 }, { x: 0, z: 2 }, prefersReducedMotion);
        this.eyes = new CueCamera(this.stand.camera, prefersReducedMotion);
        this.hands = kit.own(
            new CueHands(this.stand.surface, {
                hold: (event) => this.takeHold(event),
                onTap: (event) => this.tap(event),
                onLook: (turn, tilt) => {
                    if (!this.isAbove) {
                        this.player.look(turn, tilt);
                    }
                },
                onAim: (turn, rise) => {
                    this.player.turnAim(turn);
                    this.player.raise(rise);
                },
                onDragBall: (event) => this.dragCueBall(this.hands.spotUnder(event, this.ballHeight)),
                onStroke: (command) => this.run(command),
            }),
        );
        this.company = this.createCompany();
    }

    private createCompany(): BoardCompany<PoolState, PoolMove> {
        const readPose = (): readonly number[] => writeBody(this.ownBody);
        return {
            seat: (people) => this.seat(people),
            takePose: (seatId, pose) => this.people.takePose(seatId, pose, performance.now()),
            get pose() {
                return readPose();
            },
            confirm: (move) => this.confirm(move),
            takesKey: (press) => this.takesKey(press),
        };
    }

    public get camera(): UniversalCamera {
        return this.stand.camera;
    }

    public setPlayer(): void {
        // Everyone walks to where they want to see the table from.
    }

    // What the player sees of the match

    private get table(): PoolTable | null {
        return this.rules && tableFor(this.rules);
    }

    private get cueBall(): FlatVector | null {
        return this.place ?? this.state?.balls[0] ?? null;
    }

    /** From the cloth to the middle of a ball. */
    private get ballHeight(): number {
        return this.table?.cueBallRadius ?? 0;
    }

    private get hasToCall(): boolean {
        const { state, rules } = this;
        return state !== null && rules !== null && state.winner === null && mustCall(state, rules);
    }

    private get isDown(): boolean {
        return this.player.posture === "down";
    }

    /** Whether the player can hit the ball from how they stand. */
    private get canShoot(): boolean {
        return this.isOpen && this.isDown && !this.isAbove && (!this.hasToCall || this.pocket !== null);
    }

    private get isOwnShot(): boolean {
        return this.shot !== null && this.shot.seatId === this.people.me?.seatId;
    }

    public get controls(): BoardControls {
        const { isOpen, isDown, isAbove, isOutside, hasToCall, pocket } = this;
        const isAiming = isOpen && isDown && !isAbove;
        const needsPocket = isOpen && hasToCall;
        return {
            act: this.nextStep,
            canAct: isAbove || !isDown || this.canShoot,
            arrows: isAiming
                ? { left: "◀", right: "▶", down: "−", up: "+" }
                : { left: "◀", right: "▶", down: "▼", up: "▲" },
            areStrides: !isAiming,
            extra: needsPocket && (!isDown || pocket === null) ? "Next Pocket" : isAiming ? "Stand Up" : null,
            power: null,
            spin: isAiming ? { right: this.spin.right / MOST_SPIN, up: this.spin.up / MOST_SPIN } : null,
            stroke: this.canShoot ? (this.isGripping ? this.stroke.pull : 0) : null,
            view: { isAbove, isOutside },
        };
    }

    /** What the big button says. */
    private get nextStep(): string {
        if (this.isAbove && this.isOpen) {
            return "At the Table";
        }
        if (this.isDown) {
            return `Shoot ${this.power}%`;
        }
        return this.hasPlace || this.player.isWalking ? "Lean In" : "To the Ball";
    }

    public get task(): string | null {
        if (this.state === null) {
            return null;
        }
        const needsPocket = this.hasToCall && this.pocket === null;
        if (this.isDown && !this.hasShot && !needsPocket) {
            return "Pull the cue back, then push it through";
        }
        return describeTask(this.state, this.hasToCall, this.pocket);
    }

    public get isMoving(): boolean {
        return this.shot !== null;
    }

    // The match

    private seat(people: readonly BoardPerson[]): void {
        const computers = this.people.computers.join();
        this.people.seat(people);
        if (this.people.computers.join() !== computers) {
            // Somebody new has to get ready for the shot that is due.
            this.plannedFor = null;
        }
        const { me } = this.people;
        if (me !== null && !this.isSeated && this.cueTable !== null) {
            this.isSeated = true;
            this.player.standAt(arrivalPlace(this.cueTable.edge, me.seatIndex));
        }
    }

    public show(state: PoolState | null, rules: PoolRules): void {
        const isSame = state === this.state && this.shot === null;
        this.useRules(rules);
        this.state = state;
        this.shot = null;
        if (!isSame) {
            this.forgetChoices();
        }
        this.layBalls();
    }

    private layBalls(): void {
        const places = this.state?.balls ?? [];
        this.balls?.set.lay([this.cueBall, ...places.slice(1)]);
    }

    private forgetChoices(): void {
        this.place = null;
        this.pocket = null;
        this.spin = { right: 0, up: 0 };
        this.power = this.state?.isBreak ? USUAL_POWER.break : USUAL_POWER.shot;
        this.hasPlace = false;
        this.isLeaningNext = false;
    }

    /** Puts out the table and the balls for a game, which come in two sizes. */
    private useRules(rules: PoolRules): void {
        this.rules = rules;
        const table = tableFor(rules);
        if (!this.models.has(table)) {
            this.models.set(table, buildPoolTable(this.kit, table, this.materials));
            this.lightUp();
        }
        for (const [known, meshes] of this.models) {
            meshes.forEach((mesh) => mesh.setEnabled(known === table));
        }
        const cueTable = cueTableOf(table);
        if (cueTable.edge.halfLength !== this.cueTable?.edge.halfLength) {
            this.cueTable = cueTable;
            this.plannedFor = null;
            this.player.useTable(cueTable.edge);
            this.people.useTable(cueTable.edge);
        }
        if (this.balls?.game !== rules.game) {
            this.balls?.set.dispose();
            const count = rules.game === "nine-ball" ? 10 : 16;
            const set = this.kit.own(new PoolBalls(this.stand.surface, table, rules.game === "blackball", count));
            this.balls = { set, game: rules.game };
        }
    }

    private lightUp(): void {
        this.stand.lightUp([...[...this.models.values()].flat(), ...this.people.meshes]);
    }

    public setOpen(isOpen: boolean): void {
        if (isOpen === this.isOpen) {
            return;
        }
        this.isOpen = isOpen;
        if (!isOpen) {
            this.isGripping = false;
            this.isLeaningNext = false;
            this.hands.drop();
            if (!this.isOwnShot) {
                this.player.standUp();
            }
        }
    }

    // Shots

    private startShot(
        seatId: string,
        before: PoolState,
        move: PoolMove,
        rules: PoolRules,
        hand: { readonly pull: number; readonly isAtBall: boolean },
    ): ShownShot {
        const { balls } = withCueBall(before, rules, move.place) ?? before;
        this.balls?.set.lay(balls);
        return {
            seatId,
            move,
            balls,
            run: startShot(tableFor(rules), balls, move),
            strike: new CueStrike(move.power, hand.pull, hand.isAtBall),
            after: null,
            isSent: true,
            restSeconds: 0,
        };
    }

    public play({ seatId, before, after, move }: ShownMove<PoolState, PoolMove>, rules: PoolRules): void {
        this.useRules(rules);
        const pull = Math.max(0, this.people.bodyOf(seatId)?.pull ?? 0);
        this.shot = { ...this.startShot(seatId, before, move, rules, { pull, isAtBall: false }), after };
        this.state = after;
        this.forgetChoices();
    }

    /** Shows the player's own shot at once, and asks the table for it when the cue meets the ball. */
    private shoot(power: number, isAtBall: boolean): void {
        const { state, rules, people } = this;
        if (!this.canShoot || state === null || rules === null || people.me === null) {
            return;
        }
        const { right: side, up: follow } = this.spin;
        const move = { aim: this.player.way, power, follow, side, place: this.place, pocket: this.pocket };
        this.hasShot = true;
        this.isGripping = false;
        const isAtOnce = isAtBall || prefersReducedMotion();
        this.shot = {
            ...this.startShot(people.me.seatId, state, move, rules, { pull: 0, isAtBall: isAtOnce }),
            isSent: false,
        };
        if (isAtOnce) {
            this.sendShot(this.shot);
        }
    }

    private sendShot(shot: ShownShot): void {
        shot.isSent = true;
        this.hooks.onMove(shot.move);
    }

    private confirm({ seatId, move, after }: ShownMove<PoolState, PoolMove>): boolean {
        const { shot } = this;
        if (shot === null || shot.after !== null || !shot.isSent || shot.seatId !== seatId) {
            return false;
        }
        const { aim, power } = shot.move;
        if (move.power !== power || move.aim.x !== aim.x || move.aim.z !== aim.z) {
            return false;
        }
        shot.after = after;
        this.state = after;
        this.forgetChoices();
        return true;
    }

    public finish(): void {
        const { shot } = this;
        if (shot === null) {
            return;
        }
        if (shot.after === null) {
            // The table has not said yes yet, so the balls wait where they stop.
            if (!shot.isSent) {
                this.sendShot(shot);
            }
            if (this.shot === shot && shot.after === null) {
                this.rollBalls(shot, Number.POSITIVE_INFINITY);
                return;
            }
        }
        this.endShot(shot);
    }

    private endShot(shot: ShownShot): void {
        const isOwn = this.isOwnShot;
        this.shot = null;
        if (isOwn) {
            this.riseFrom(shot);
        }
        this.layBalls();
    }

    /** Stands the player up where they shot from, with their eyes on the table. */
    private riseFrom({ balls, move }: ShownShot): void {
        if (this.isDown) {
            const way = unitOf(move.aim);
            this.player.settleAt(this.readShot(balls[0]!, way, { pull: 0, tip: { right: 0, up: 0 } }).stance.place);
            this.player.standUp();
            this.player.watch();
        }
    }

    private rollBalls({ run }: ShownShot, due: number): void {
        const { motion, balls } = run;
        while (motion.seconds < due && !motion.isAtRest) {
            for (const event of motion.step()) {
                if (event.kind === "pocket") {
                    const { position } = this.table!.surface.pockets[event.pocket];
                    this.balls?.set.drop(balls[event.piece], position);
                }
            }
        }
        motion.pieces.forEach((piece, index) => {
            if (piece !== null) {
                this.balls?.set.roll(balls[index], piece.position);
            }
        });
    }

    private followShot(shot: ShownShot, seconds: number): void {
        const { strike, run } = shot;
        strike.step(seconds, this.people.isDown(shot.seatId));
        if (!strike.hasHit) {
            return;
        }
        if (!shot.isSent) {
            this.sendShot(shot);
            if (this.shot !== shot) {
                return;
            }
        }
        this.rollBalls(shot, strike.sinceHit);
        if (strike.isOver && this.isOwnShot) {
            this.riseFrom(shot);
        }
        if (run.motion.isAtRest) {
            shot.restSeconds += seconds;
            if (shot.restSeconds >= REST_SECONDS && strike.isOver && shot.after !== null) {
                this.endShot(shot);
            }
        }
    }

    // The player's hands and feet

    private takesKey(press: KeyPress): boolean {
        // Down over the cue, the same keys aim it. After a shot they take the player on their way.
        const isBusy = this.isDown && !(this.isOwnShot && this.shot!.strike.hasHit);
        const takes = !isBusy && this.hands.takesKey(press);
        if (takes) {
            this.leaveSpot();
        }
        return takes;
    }

    /** The player goes their own way, and is not sent to a ball any more. */
    private leaveSpot(): void {
        this.isLeaningNext = false;
        this.hasPlace = this.isOpen;
    }

    public run(command: BoardCommand): void {
        const { player } = this;
        switch (command.action) {
            case "act":
                this.act();
                break;
            case "walk":
                this.leaveSpot();
                this.hands.walk(command.right, command.up);
                break;
            case "lean":
                if (this.isDown) {
                    this.standUp();
                } else {
                    this.leanIn();
                }
                break;
            case "look":
                this.hands.drop();
                if (command.from === "above") {
                    this.isAbove = !this.isAbove;
                } else {
                    this.isOutside = this.isAbove ? this.isOutside : !this.isOutside;
                    this.isAbove = false;
                }
                break;
            case "extra":
                if (this.controls.extra === "Stand Up") {
                    this.standUp();
                } else if (this.isOpen && this.hasToCall) {
                    this.pocket = ((this.pocket ?? -1) + 1) % (this.table?.surface.pockets.length ?? 1);
                }
                break;
            case "move":
                if (this.isOpen && this.isDown && !this.isGripping) {
                    player.turnAim(command.right * (command.isFast ? FAST_TURN : FINE_TURN));
                    const power = this.power + command.up * (command.isFast ? FAST_POWER : 1);
                    this.power = Math.min(HARDEST, Math.max(1, power));
                }
                break;
            case "nudge":
                this.setSpin(this.spin.right + command.right, this.spin.up + command.up);
                break;
            case "spin":
                this.setSpin(Math.round(command.right * MOST_SPIN), Math.round(command.up * MOST_SPIN));
                break;
            case "grip":
                this.isGripping = this.canShoot;
                this.stroke.begin(command.y, command.wholePull, command.timeMs);
                break;
            case "stroke":
                this.push(command.y, command.timeMs);
                break;
            case "ungrip":
                this.isGripping = false;
                break;
        }
    }

    /** What the big button does next. */
    private act(): void {
        if (!this.isOpen) {
            return;
        }
        if (this.isAbove) {
            this.isAbove = false;
        } else if (this.isDown) {
            this.shoot(this.power, false);
        } else if (this.player.isWalking) {
            this.isLeaningNext = true;
        } else if (this.hasPlace) {
            this.leanIn();
        } else {
            this.walkToFirst();
        }
    }

    private push(y: number, timeMs: number): void {
        const power = this.isGripping ? this.stroke.follow(y, timeMs) : null;
        if (power !== null) {
            this.power = power;
            this.shoot(power, true);
        }
    }

    private standUp(): void {
        this.isGripping = false;
        this.hands.drop();
        this.player.standUp();
        this.player.watch();
    }

    private leanIn(): void {
        const { cueBall } = this;
        if (this.isOpen && cueBall !== null) {
            this.hands.letGo();
            this.isAbove = false;
            this.isLeaningNext = false;
            this.hasPlace = true;
            this.player.leanIn(cueBall);
        }
    }

    /** Walks to where the cue points from the cue ball to a spot. */
    private walkToAimAt(spot: FlatVector): void {
        const { cueBall } = this;
        if (cueBall !== null) {
            const way = unitOf(minus(spot, cueBall));
            const { stance } = this.readShot(cueBall, way, { pull: 0, tip: { right: 0, up: 0 } });
            this.hasPlace = true;
            this.isLeaningNext = false;
            this.player.walkTo(stance.place, true);
        }
    }

    /** Walks to the nearest ball that the player may hit, and rather to one that nothing is in front of. */
    private walkToFirst(): void {
        const { state, rules, cueBall } = this;
        if (state === null || rules === null || cueBall === null) {
            return;
        }
        const things = this.othersAt(state.balls);
        const candidates = ballsOn(state, rules).map((ball) => {
            const off = minus(state.balls[ball]!, cueBall);
            const hit = findFirstHit(this.cueBallAt(cueBall), unitOf(off), things, Number.POSITIVE_INFINITY);
            return { ball, distance: Math.hypot(off.x, off.z), isClear: hit.index === ball };
        });
        candidates.sort((a, b) => Number(b.isClear) - Number(a.isClear) || a.distance - b.distance);
        this.walkToAimAt(state.balls[candidates[0]?.ball ?? 0] ?? cueBall);
    }

    private setSpin(right: number, up: number): void {
        // A cue that strikes too near the edge slips off.
        const size = Math.hypot(right, up);
        const share = size > MOST_SPIN ? MOST_SPIN / size : 1;
        if (this.isOpen && this.isDown) {
            this.spin = { right: Math.trunc(right * share), up: Math.trunc(up * share) };
        }
    }

    private takeHold(event: PointerEvent): HandHold | null {
        const isStrokeButton = event.button === 2;
        if (event.button !== 0 && !isStrokeButton) {
            return null;
        }
        const spot = this.hands.spotUnder(event, this.ballHeight);
        const isAiming = this.isOpen && this.isDown && !this.isAbove;
        if (isAiming) {
            const isOnCue = isStrokeButton || (spot !== null && this.isOnCue(spot));
            return this.canShoot && isOnCue ? "cue" : isStrokeButton ? null : "aim";
        }
        if (isStrokeButton) {
            return null;
        }
        if (this.isOpen && spot !== null && this.canPickUp(spot)) {
            return "ball";
        }
        // From above, a tap can only choose a pocket.
        return "look";
    }

    /** Whether a spot at the height of the ball is on the cue behind it. */
    private isOnCue(spot: FlatVector): boolean {
        const { cueBall, player } = this;
        if (cueBall === null) {
            return false;
        }
        const off = minus(cueBall, spot);
        const { x, z } = player.way;
        return off.x * x + off.z * z > 0 && Math.abs(off.x * z - off.z * x) < CUE_REACH;
    }

    private tap(event: PointerEvent): void {
        const spot = this.hands.spotUnder(event, this.ballHeight);
        if (spot !== null && this.choosePocketAt(spot)) {
            return;
        }
        if (this.isAbove || this.isDown) {
            return;
        }
        const ball = spot === null ? -1 : this.ballAt(spot);
        if (this.isOpen && ball === 0) {
            this.leanIn();
        } else if (this.isOpen && ball > 0) {
            this.walkToAimAt(this.state!.balls[ball]!);
        } else if (this.cueTable !== null) {
            const { edge, railHeight } = this.cueTable;
            const onRail = this.hands.spotUnder(event, railHeight);
            const onFloor = this.hands.spotUnder(event, -FELT_HEIGHT);
            // The table hides the floor behind it.
            if (onFloor !== null && (onRail === null || awayFrom(edge, onRail).gap > 0)) {
                this.leaveSpot();
                this.player.walkTo(onFloor, true);
            }
        }
    }

    /** The ball nearest to a spot, or -1 when none is near. */
    private ballAt({ x, z }: FlatVector): number {
        const places = [this.cueBall, ...(this.state?.balls.slice(1) ?? [])];
        const distances = places.map((place) =>
            place === null ? Number.POSITIVE_INFINITY : Math.hypot(place.x - x, place.z - z),
        );
        const nearest = Math.min(...distances);
        return nearest < BALL_REACH ? distances.indexOf(nearest) : -1;
    }

    private canPickUp(spot: FlatVector): boolean {
        return this.state !== null && this.state.cueBall !== "none" && this.ballAt(spot) === 0;
    }

    private dragCueBall(spot: FlatVector | null): void {
        const { state, rules } = this;
        if (this.isOpen && spot !== null && state !== null && rules !== null && canPlaceCueBall(state, rules, spot)) {
            this.place = spot;
            this.layBalls();
        }
    }

    private choosePocketAt({ x, z }: FlatVector): boolean {
        const pockets = this.isOpen && this.hasToCall ? (this.table?.surface.pockets ?? []) : [];
        const pocket = pockets.findIndex(({ position }) => Math.hypot(position.x - x, position.z - z) < POCKET_REACH);
        if (pocket !== -1) {
            this.pocket = pocket;
        }
        return pocket !== -1;
    }

    // Time

    public update(seconds: number, cover: ScreenCover): void {
        this.balls?.set.update(seconds);
        if (this.cueTable === null) {
            return;
        }
        if (this.shot !== null) {
            this.followShot(this.shot, seconds);
        }
        this.stepPlayer(seconds);
        this.stepPeople(seconds);
        this.look(seconds, cover, this.cueTable);
        this.draw();
        const controls = JSON.stringify([this.controls, this.task]);
        if (controls !== this.lastControls) {
            this.lastControls = controls;
            this.hooks.onChange();
        }
    }

    private stepPlayer(seconds: number): void {
        const { player, hands } = this;
        const { steps, circling } = hands;
        const ball = this.isOpen ? this.cueBall : null;
        player.circle(circling);
        player.step(seconds, steps, ball);
        if (ball === null) {
            return;
        }
        if (this.isLeaningNext && !player.isWalking) {
            this.leanIn();
        }
        if (this.isDown) {
            player.settleAt(this.readShot(ball, player.way, { pull: 0, tip: { right: 0, up: 0 } }).stance.place);
        }
    }

    private get ownBody(): CueBody {
        const { player, place, isOpen, spin } = this;
        return {
            posture: player.posture,
            place: player.place,
            heading: player.heading,
            pull: this.isGripping ? this.stroke.pull : 0,
            tip: spin,
            ball: isOpen ? place : null,
        };
    }

    private stepPeople(seconds: number): void {
        const { state, people, shot } = this;
        const next = state === null || state.winner !== null ? null : people.playing(state.player);
        if (shot === null) {
            this.sendComputer(next);
        }
        const ball = shot === null ? this.cueBall : null;
        people.step(seconds, performance.now(), this.ownBody, {
            turn: next === null || ball === null ? null : { seatId: next.seatId, ball },
            strike: shot === null || shot.strike.isOver ? null : { seatId: shot.seatId, body: this.strikeBody(shot) },
            readShot: (at, way, body) => this.readShot(at, way, body),
        });
        if (shot === null && next !== null && !next.isMe) {
            this.followBallInHand(people.bodyOf(next.seatId)?.ball ?? null);
        }
    }

    /** Lets a computer that is on turn get ready, and one that is not get out of the way. */
    private sendComputer(next: BoardPerson | null): void {
        const { state, rules, people } = this;
        if (state === this.plannedFor || state === null || rules === null) {
            return;
        }
        this.plannedFor = state;
        for (const seatId of people.computers) {
            if (seatId !== next?.seatId) {
                people.send(seatId, null);
                continue;
            }
            // Without chance, it looks where it is going to shoot, and misses only when it does.
            const { aim, place } = choosePoolMove(state, rules, next.level!, (count) => Math.floor(count / 2));
            const ball = place ?? state.balls[0];
            if (ball !== null) {
                const { stance } = this.readShot(ball, unitOf(aim), { pull: 0, tip: { right: 0, up: 0 } });
                people.send(seatId, { place: stance.place, ball });
            }
        }
    }

    private followBallInHand(spot: FlatVector | null): void {
        const { state, rules, place } = this;
        const isNew = spot !== null && (place === null || spot.x !== place.x || spot.z !== place.z);
        if (isNew && state !== null && rules !== null && canPlaceCueBall(state, rules, spot)) {
            this.place = spot;
            this.layBalls();
        }
    }

    private strikeBody({ balls, move, strike }: ShownShot): CueBody {
        const ball = balls[0]!;
        const way = unitOf(move.aim);
        const tip = { right: move.side, up: move.follow };
        const { stance } = this.readShot(ball, way, { pull: 0, tip });
        return {
            posture: "down",
            place: stance.place,
            heading: Math.atan2(way.x, way.z),
            pull: strike.pull,
            tip,
            ball,
        };
    }

    private cueBallAt(position: FlatVector): RoundThing {
        return { position, radius: this.table!.cueBallRadius };
    }

    private othersAt(places: BallPlaces): readonly (RoundThing | null)[] {
        const radius = this.table!.ballRadius;
        return places.map((position, ball) => (position === null || ball === 0 ? null : { position, radius }));
    }

    private readShot(ball: FlatVector, way: FlatVector, { pull, tip }: Pick<CueBody, "pull" | "tip">): FigureShot {
        const table = this.cueTable!;
        const step = (this.table!.cueBallRadius * SPIN_REACH) / MOST_SPIN;
        const others = this.othersAt(this.shot?.balls ?? this.state?.balls ?? []);
        const thing = this.cueBallAt(ball);
        return {
            table,
            ball: thing,
            way,
            stance: stanceFor(table, thing, way, others),
            pull,
            aside: { right: tip.right * step, up: tip.up * step },
        };
    }

    private look(seconds: number, cover: ScreenCover, { edge }: CueTable): void {
        const { player, isAbove, isOutside, shot } = this;
        // Once the ball is on its way, they may walk off at any time.
        const isBusy = shot !== null && !shot.strike.isOver && (this.isDown || !shot.strike.hasHit);
        const own = isBusy && this.isOwnShot ? shot : null;
        const ball = own?.balls[0] ?? (this.isOpen ? this.cueBall : null);
        const isOver = (own !== null || this.isDown) && ball !== null;
        let sight: Sight;
        if (isOver) {
            const way = own === null ? player.way : unitOf(own.move.aim);
            const target = this.readShot(ball, way, { pull: 0, tip: { right: 0, up: 0 } });
            sight = downSight(target, FELT_HEIGHT, player.lift, isOutside);
        } else {
            sight = standingSight(player, edge, isOutside);
        }
        const kind = isAbove ? "above" : `${isOver ? "down" : player.posture} ${isOutside}`;
        this.eyes.follow(
            seconds,
            isAbove ? this.fromAbove(cover) : toCamera(sight, isOver, cover, screenAspect(this.kit)),
            kind,
        );
        const isInOwnHead = !isOutside && this.eyes.distanceLeft < IN_HEAD;
        this.people.show(isAbove ? null : { place: sight.eye, isInOwnHead });
    }

    private fromAbove(cover: ScreenCover): CameraSight {
        const { length, width } = this.table!;
        const margin = RAIL_WIDTH + 0.03;
        const bounds = { width: toScene(length + margin * 2), depth: toScene(width + margin * 2) };
        return this.stand.lookDown(bounds, cover);
    }

    private draw(): void {
        const { state, table, cueBall, player, rules } = this;
        const pocket =
            this.shot === null ? (this.isOpen && this.hasToCall ? this.pocket : null) : this.shot.move.pocket;
        this.showPocket(pocket);
        const spots = this.balls?.set.spots ?? [];
        this.shadows.lay(spots.map(({ place, radius }) => ({ place, radius: radius * BALL_SHADOW.size })));
        const isAiming = this.isOpen && this.isDown && this.shot === null && rules?.aimingHelp !== "none";
        if (!isAiming || state === null || table === null || cueBall === null) {
            this.line.hide();
            return;
        }
        const { cueBallRadius, length, width } = table;
        const own = this.cueBallAt(cueBall);
        const farthest = distanceToEdge(cueBall, player.way, length / 2 - cueBallRadius, width / 2 - cueBallRadius);
        const hit = findFirstHit(own, player.way, this.othersAt(state.balls), farthest);
        this.line.show(own, player.way, hit, rules?.aimingHelp === "short");
    }

    private showPocket(pocket: number | null): void {
        this.pocketRing.setEnabled(pocket !== null);
        const place = pocket === null ? undefined : this.table?.surface.pockets[pocket];
        if (place !== undefined) {
            this.pocketRing.position.set(toScene(place.position.x), toScene(0.05), toScene(place.position.z));
            this.pocketRing.scaling.setAll(toScene((place.radius + 0.022) * 2));
        }
    }
}

/** A sight as the camera takes it, which hangs over the middle of the cloth. */
function toCamera(
    { eye, heading, pitch }: Sight,
    isDown: boolean,
    { top, bottom }: ScreenCover,
    aspect: number,
): CameraSight {
    const posture = isDown ? "down" : "standing";
    const upright = 2 * Math.atan(Math.tan(NARROWEST[posture]) / aspect);
    const fieldOfView = Math.max(FIELD_OF_VIEW[posture], upright);
    // The panels at the bottom hide more than the one at the top, so a player who aims looks a little lower.
    const lower = isDown ? Math.atan((bottom - top) * Math.tan(fieldOfView / 2)) : 0;
    return {
        x: toScene(eye.x),
        y: toScene(eye.y - FELT_HEIGHT),
        z: toScene(eye.z),
        heading,
        pitch: pitch + lower,
        fieldOfView,
    };
}
