import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { aimMark, followHand, HandMark, readThrow } from "../../games/darts/DartHand";
import { BoardSpot, BULL_HEIGHT, middleOf, RINGS } from "../../games/darts/rules/DartBoard";
import { chooseTarget, DARTS_IN_A_VISIT, DartsMove, DartsState } from "../../games/darts/rules/DartsEngine";
import type { DartsRules } from "../../games/darts/rules/DartsRules";
import { describeDartsTask } from "../../games/darts/rules/DartsText";
import { swayAt } from "../../games/HandSway";
import type { ShownMove } from "../../games/MatchSession";
import { boardPrompts } from "../../ui/KeyPrompts";
import type { BoardCommand, BoardControls, ScreenCover } from "../../ui/MatchView";
import type { KeyPress } from "../../ui/Shortcuts";
import { Theme } from "../../ui/Theme";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { screenAspect } from "../components/FeltView";
import { CueCamera } from "../cues/CueCamera";
import { CueHands, ViewPress } from "../cues/CueHands";
import type { Steps } from "../figures/KeyWalk";
import { FloorKit, toScene } from "../floor/FloorKit";
import { createTableMaterials } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import type { BoardCompany, BoardHooks, BoardPerson, MatchBoard } from "../matches/MatchBoard";
import { FLOOR_LAYER } from "../SceneLayers";
import type { Sight } from "../seats/Sight";
import { DartArm, DRAWN } from "./DartArm";
import { DartBody, writeDartBody } from "./DartBody";
import { buildDartboard } from "./DartBoardModel";
import { BoardMoment, DartCompany } from "./DartCompany";
import { aimingSight, nearSight, walkingSight } from "./DartEyes";
import { BOARD_Z, LINE_REACH, LINE_Z } from "./DartPlan";
import { DartPlayer } from "./DartPlayer";
import type { PlacedDart } from "./DartPose";
import { DartSet, DrawnDart, flyingDart, stuckDart } from "./DartSet";
import { ScoreSlate } from "./ScoreSlate";

/** How far the hand sways when it is steadied by a finger or a mouse, and when it is not, in millimetres. */
const HELD_SWAY = 7;
const FREE_SWAY = 24;
/** A finger hides what is under it, so it aims this far above itself. */
const FINGER_LIFT = 55;
const STEP = { fine: 3, fast: 14 };
const FARTHEST_THROW = 600;
const FLIGHT_SECONDS = 0.2;
const STICK_SECONDS = 0.4;
/** Time to read a visit before the next player steps up. */
const VISIT_SECONDS = 1.2;
/** A tap this near to the line, in metres, takes the player to it. */
const LINE_TAP = 0.45;
/** Near enough to the player's own head to be inside it, in scene units. */
const IN_HEAD = 1;

/** A throw that is being shown. */
interface ShownThrow {
    readonly seatId: string;
    readonly to: BoardSpot;
    /** Which dart of the visit it is, from 0. */
    readonly index: number;
    readonly isVisitOver: boolean;
    readonly arm: DartArm;
    /** Where the dart was when the hand let go of it. */
    from: PlacedDart | null;
}

/** A dartboard on the wall, and the people who walk up to the line and throw at it. */
export class DartsBoard implements MatchBoard<DartsState, DartsMove, DartsRules> {
    public readonly camera: UniversalCamera;
    public readonly company: BoardCompany<DartsState, DartsMove>;
    /** The floor under the board. Everything is placed from here. */
    private readonly floor: TransformNode;
    private readonly darts: DartSet;
    private readonly slate: ScoreSlate;
    private readonly people: DartCompany;
    private readonly hands: CueHands;
    private readonly eyes: CueCamera;
    private readonly sight: Mesh;
    private player = new DartPlayer(0, prefersReducedMotion);
    private isSeated = false;
    private state: DartsState | null = null;
    private rules: DartsRules | null = null;
    private throwing: ShownThrow | null = null;
    /** The player's own arm, which throws before the table has said yes. */
    private ownArm: DartArm | null = null;
    private isOpen = false;
    /** Where the player means to throw, before the hand sways. */
    private aim: BoardSpot = middleOf(20, 3);
    private hold: { readonly pointerId: number; readonly lift: number; readonly trail: readonly HandMark[] } | null =
        null;
    private swaySeconds = 0;
    private isNear = false;
    private isOutside = false;
    private hasThrown = false;
    private lastControls = "";

    constructor(
        private readonly kit: FloorKit,
        private readonly hooks: BoardHooks<DartsMove>,
    ) {
        const { scene } = kit;
        const light = createStationLight(kit, "dartsLight");
        const meshes = buildDartboard(kit, createTableMaterials(kit));
        this.floor = kit.hang(new TransformNode("dartsFloor", scene));
        this.camera = kit.own(new UniversalCamera("dartsCamera", Vector3.Zero(), scene));
        this.camera.parent = this.floor;
        this.camera.minZ = toScene(0.05);
        this.camera.maxZ = toScene(40);
        this.camera.layerMask |= FLOOR_LAYER;
        this.eyes = new CueCamera(this.camera, prefersReducedMotion);
        this.darts = new DartSet(kit);
        this.slate = new ScoreSlate(kit);
        this.people = new DartCompany(kit, prefersReducedMotion, (mesh) => light.includedOnlyMeshes.push(mesh));
        light.includedOnlyMeshes = [...meshes, ...this.darts.meshes, ...this.people.meshes];
        this.sight = this.createSight();
        this.hands = kit.own(
            new CueHands(this.floor, {
                hold: ({ button }) => (button === 0 && (this.isNear || !this.player.isAtLine) ? "look" : null),
                onTap: (event) => this.tap(event),
                onLook: (turn, tilt) => {
                    if (!this.isNear) {
                        this.player.look(turn, tilt);
                    }
                },
                onAim: () => undefined,
                onDragBall: () => undefined,
                onStroke: () => undefined,
            }),
        );
        this.company = this.createCompany();

        const presses = scene.onPointerObservable.add(
            ({ event }) => this.onPress(event as PointerEvent),
            PointerEventTypes.POINTERDOWN,
        );
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.onLost);
        kit.own({
            dispose: () => {
                scene.onPointerObservable.remove(presses);
                window.removeEventListener("pointermove", this.onMove);
                window.removeEventListener("pointerup", this.onUp);
                window.removeEventListener("pointercancel", this.onLost);
            },
        });
    }

    private createSight(): Mesh {
        const { kit } = this;
        const ring = MeshBuilder.CreateTorus(
            "dartSight",
            { diameter: toScene(0.022), thickness: toScene(0.0028), tessellation: 36 },
            kit.scene,
        );
        ring.rotation.x = Math.PI / 2;
        ring.setEnabled(false);
        return kit.place(ring, kit.material("dartSight", { color: Theme.color.neon, glow: 1 }));
    }

    private createCompany(): BoardCompany<DartsState, DartsMove> {
        const readPose = (): readonly number[] => writeDartBody(this.ownBody);
        return {
            seat: (people) => this.seat(people),
            takePose: (seatId, pose) => this.people.takePose(seatId, pose, performance.now()),
            get pose() {
                return readPose();
            },
            confirm: () => false,
            takesKey: (press) => this.takesKey(press),
        };
    }

    // What the player sees of the match

    /** Whoever throws next. */
    private get next(): BoardPerson | null {
        const { state } = this;
        return state === null || state.winner !== null ? null : this.people.playing(state.player);
    }

    private get isOwnTurn(): boolean {
        return this.next?.isMe === true;
    }

    private get canAim(): boolean {
        return this.isOpen && this.player.isAtLine && !this.isNear && this.throwing === null && this.ownArm === null;
    }

    public get controls(): BoardControls {
        const { isOpen, isNear, isOutside, canAim, hold } = this;
        const { isAtLine, isWalking } = this.player;
        return {
            act: isOpen && isNear ? "Look Up" : isAtLine ? "Throw" : "To the Line",
            canAct: isNear || (isAtLine ? canAim && hold === null : !isWalking || !isOpen),
            arrows: { left: "◀", right: "▶", down: "▼", up: "▲" },
            areStrides: !isAtLine,
            extra: isAtLine && isOpen ? "Step Back" : null,
            power: null,
            spin: null,
            view: { isAbove: isNear, isOutside, names: ["The Board", "Look Up"] },
        };
    }

    public get task(): string | null {
        const { state, player, hasThrown } = this;
        return state && describeDartsTask(state, player.isAtLine, hasThrown);
    }

    public get isMoving(): boolean {
        return this.throwing !== null;
    }

    public setPlayer(): void {
        // Everyone throws from the same line.
    }

    // The match

    private seat(people: readonly BoardPerson[]): void {
        this.people.seat(people);
        const { me } = this.people;
        if (me !== null && !this.isSeated) {
            this.isSeated = true;
            this.player = new DartPlayer(me.seatIndex, prefersReducedMotion);
        }
    }

    public show(state: DartsState | null, rules: DartsRules): void {
        if (state !== this.state) {
            this.ownArm = null;
        }
        this.state = state;
        this.rules = rules;
        this.throwing = null;
    }

    public play({ seatId, after }: ShownMove<DartsState, DartsMove>, rules: DartsRules): void {
        const index = after.darts.length - 1;
        const isOwn = seatId === this.people.me?.seatId;
        this.state = after;
        this.rules = rules;
        this.throwing = {
            seatId,
            to: after.darts[index],
            index,
            isVisitOver: after.thrown === 0 || after.winner !== null,
            arm: (isOwn ? this.ownArm : null) ?? new DartArm(this.people.drawOf(seatId)),
            from: null,
        };
        this.ownArm = null;
    }

    public finish(): void {
        this.throwing = null;
        this.ownArm = null;
    }

    public setOpen(isOpen: boolean): void {
        this.isOpen = isOpen;
        if (!isOpen) {
            this.hold = null;
        }
    }

    // The player's hands and feet

    private takesKey(press: KeyPress): boolean {
        // At the line, the arrows aim, and the letters go on to move the feet.
        const isTaken = !(this.player.isAtLine && press.code.startsWith("Arrow")) && this.hands.takesKey(press);
        if (isTaken) {
            this.isNear = false;
        }
        return isTaken;
    }

    public run(command: BoardCommand): void {
        switch (command.action) {
            case "act":
                this.act();
                break;
            case "extra":
                this.stepBack();
                break;
            case "lean":
                if (this.player.isAtLine) {
                    this.stepBack();
                } else {
                    this.walkToLine();
                }
                break;
            case "walk":
                this.hands.walk(command.right, command.up);
                break;
            case "look":
                this.hands.drop();
                this.hold = null;
                if (command.from === "above") {
                    this.isNear = !this.isNear;
                } else {
                    this.isOutside = this.isNear ? this.isOutside : !this.isOutside;
                    this.isNear = false;
                }
                break;
            case "move":
            case "nudge":
                this.moveAim(command.right, command.up, command.action === "move" && !command.isFast);
                break;
        }
    }

    /** What the big button does next. */
    private act(): void {
        if (this.isNear) {
            this.isNear = false;
        } else if (this.player.isAtLine) {
            this.throwAt(this.swayed(this.aim, FREE_SWAY), 0);
        } else {
            this.walkToLine();
        }
    }

    private walkToLine(): void {
        if (this.isOwnTurn) {
            this.hands.letGo();
            this.player.walkToLine();
        }
    }

    private stepBack(): void {
        if (this.player.isAtLine) {
            this.hold = null;
            this.player.stepBack();
        }
    }

    private moveAim(right: number, up: number, isFine: boolean): void {
        // A key that brought the player to the line may still be down.
        if (this.player.isAtLine && this.hands.steps.forward === 0) {
            const step = isFine ? STEP.fine : STEP.fast;
            const keep = (value: number): number => Math.max(-RINGS.board, Math.min(RINGS.board, value));
            this.aim = { right: keep(this.aim.right + right * step), up: keep(this.aim.up + up * step) };
        }
    }

    private swayed({ right, up }: BoardSpot, reach: number): BoardSpot {
        const sway = swayAt(this.swaySeconds, reach);
        return { right: right + sway.right, up: up + sway.up };
    }

    /** @param draw How far the hand is drawn back already. */
    private throwAt({ right, up }: BoardSpot, draw: number): void {
        if (this.canAim) {
            const round = (value: number): number =>
                Math.round(Math.max(-FARTHEST_THROW, Math.min(FARTHEST_THROW, value)) * 10) / 10 + 0;
            this.hasThrown = true;
            this.ownArm = new DartArm(draw);
            this.hooks.onMove({ right: round(right), up: round(up) });
        }
    }

    private tap(event: ViewPress): void {
        if (this.isNear) {
            return;
        }
        const spot = this.hands.spotUnder(event);
        // A tap on the board or the wall goes over the floor, or behind it.
        const isAtBoard = spot === null || spot.z < LINE_Z;
        const isAtLine = spot !== null && spot.z < LINE_Z + LINE_TAP && Math.abs(spot.x) < LINE_REACH;
        if (this.isOwnTurn && (isAtBoard || isAtLine)) {
            this.walkToLine();
        } else if (!isAtBoard) {
            this.player.walkTo(spot);
        }
    }

    /** The spot on the board that a place on the page is in front of, or null when it is in front of none. */
    private spotAt(clientX: number, clientY: number): BoardSpot | null {
        const { scene } = this.kit;
        const canvas = scene.getEngine().getInputElementClientRect();
        if (canvas === null) {
            return null;
        }
        const ray = scene.createPickingRay(clientX - canvas.left, clientY - canvas.top, Matrix.Identity(), this.camera);
        const toFloor = Matrix.Invert(this.floor.getWorldMatrix());
        const eye = Vector3.TransformCoordinates(ray.origin, toFloor);
        const sight = Vector3.TransformNormal(ray.direction, toFloor);
        const reach = (toScene(BOARD_Z) - eye.z) / sight.z;
        const millimetres = 1000 / toScene(1);
        return reach > 0
            ? {
                  right: -(eye.x + sight.x * reach) * millimetres,
                  up: (eye.y + sight.y * reach) * millimetres - BULL_HEIGHT * 1000,
              }
            : null;
    }

    private onPress(event: PointerEvent): void {
        if (this.canAim && this.hold === null && event.button === 0) {
            const lift = event.pointerType === "touch" ? FINGER_LIFT : 0;
            this.hold = { pointerId: event.pointerId, lift, trail: [markOf(event)] };
            this.follow();
            this.hooks.onChange();
        }
    }

    private readonly onMove = (event: PointerEvent): void => {
        const { hold } = this;
        if (hold === null || event.pointerId !== hold.pointerId) {
            return;
        }
        const moves = event.getCoalescedEvents?.() ?? [];
        const marks = (moves.length > 0 ? moves : [event]).map(markOf);
        const trail = marks.reduce((known, mark) => followHand(known, mark), hold.trail);
        this.hold = { ...hold, trail };
        this.follow();
    };

    /** Aims where the hand was before it began to flick, because the flick itself moves it. */
    private follow(): void {
        if (this.hold !== null) {
            const { x, y } = aimMark(this.hold.trail);
            const spot = this.spotAt(x * window.innerHeight, y * window.innerHeight);
            if (spot !== null) {
                this.aim = { right: spot.right, up: spot.up + this.hold.lift };
            }
        }
    }

    private readonly onUp = ({ pointerId, timeStamp }: PointerEvent): void => {
        const { hold } = this;
        if (hold === null || pointerId !== hold.pointerId) {
            return;
        }
        const error = readThrow(hold.trail, timeStamp);
        this.hold = null;
        if (error !== null) {
            const { right, up } = this.swayed(this.aim, HELD_SWAY);
            this.throwAt({ right: right + error.right, up: up + error.up }, DRAWN.draw);
        }
        this.hooks.onChange();
    };

    private readonly onLost = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.hold?.pointerId) {
            this.hold = null;
            this.hooks.onChange();
        }
    };

    // Time

    public update(seconds: number, cover: ScreenCover): void {
        this.swaySeconds += seconds;
        this.stepPlayer(seconds);
        // The table may not have said yes yet, and until then the hand keeps the dart.
        this.ownArm?.step(seconds, true, false);
        const { throwing } = this;
        throwing?.arm.step(seconds, this.people.isReady(throwing.seatId));
        this.people.step(seconds, performance.now(), this.ownBody, this.moment);
        const flying = throwing === null ? null : this.followThrow(throwing);
        const handDarts = this.look(seconds, cover);
        this.darts.lay([
            ...handDarts.map((dart) => ({ ...dart, roll: 0 })),
            ...this.stuck.map((spot, index) => stuckDart(spot, index)),
            ...(flying === null ? [] : [flying]),
        ]);
        this.showSight();
        this.writeScores();
        const controls = JSON.stringify([this.controls, this.task]);
        if (controls !== this.lastControls) {
            this.lastControls = controls;
            this.hooks.onChange();
        }
    }

    private stepPlayer(seconds: number): void {
        const { player, hands } = this;
        hands.wantMouse(player.isAtLine || this.isNear ? null : boardPrompts(this.controls));
        const held = hands.steps;
        const steps: Steps = { ...held, sideways: held.sideways || hands.circling };
        const isTheirs = this.isOwnTurn || this.throwing?.seatId === this.people.me?.seatId;
        if (player.isAtLine && !isTheirs) {
            this.hold = null;
            player.stepAside();
        }
        player.step(seconds, steps, this.isOwnTurn);
    }

    private get ownBody(): DartBody {
        const { player, aim, hold } = this;
        const { isAtLine, place, heading } = player;
        const keep = (value: number): number => Math.max(-FARTHEST_THROW, Math.min(FARTHEST_THROW, value));
        const swayed = this.swayed(aim, hold === null ? FREE_SWAY : HELD_SWAY);
        return {
            isAtLine,
            place,
            heading,
            aim: { right: keep(swayed.right), up: keep(swayed.up) },
            draw: hold === null ? 0 : DRAWN.draw,
        };
    }

    private get moment(): BoardMoment {
        const { throwing, state, rules, next, ownArm } = this;
        if (throwing !== null) {
            const { seatId, to, index, arm, from } = throwing;
            const darts = DARTS_IN_A_VISIT - index - (from === null ? 0 : 1);
            return { turn: { seatId, aim: to, darts }, arm: arm.state, isThrowing: true, hasLetGo: from !== null };
        }
        if (next === null || state === null || rules === null) {
            return { turn: null, arm: null, isThrowing: false, hasLetGo: false };
        }
        const aim = next.isMe ? this.ownBody.aim : chooseTarget(state, rules);
        const turn = { seatId: next.seatId, aim, darts: DARTS_IN_A_VISIT - state.thrown };
        return { turn, arm: ownArm?.state ?? null, isThrowing: ownArm !== null, hasLetGo: false };
    }

    /** The darts in the board. The last visit's are pulled out when the next player gets to the line. */
    private get stuck(): readonly BoardSpot[] {
        const { state, throwing, next } = this;
        if (throwing !== null) {
            return state?.darts.slice(0, throwing.index) ?? [];
        }
        const isNewVisit = state?.thrown === 0 && next !== null && this.people.isReady(next.seatId);
        return isNewVisit ? [] : (state?.darts ?? []);
    }

    /** Shows a dart on its way once the hand has let go of it. */
    private followThrow(shown: ShownThrow): DrawnDart | null {
        const { arm, seatId, to, index, isVisitOver } = shown;
        if (!arm.hasLetGo) {
            return null;
        }
        const end = stuckDart(to, index);
        shown.from ??= this.people.dartOf(seatId) ?? end;
        const share = Math.min(1, arm.sinceRelease / FLIGHT_SECONDS);
        if (arm.sinceRelease >= FLIGHT_SECONDS + STICK_SECONDS + (isVisitOver ? VISIT_SECONDS : 0)) {
            this.finish();
        }
        return share === 1 ? end : flyingDart(shown.from, end, share);
    }

    /** Points the camera and draws everyone. Returns the darts in their hands. */
    private look(seconds: number, cover: ScreenCover): readonly PlacedDart[] {
        const { player, isNear, isOutside } = this;
        const aspect = screenAspect(this.kit);
        const edges = { ...cover, left: 0 };
        const { isAtLine } = player;
        const sight = isNear
            ? nearSight(aspect, edges)
            : isAtLine
              ? aimingSight(player, isOutside, aspect, edges)
              : walkingSight(player, isOutside, aspect);
        this.eyes.follow(seconds, toCamera(sight), isNear ? "near" : `${isAtLine} ${isOutside}`);
        const isInOwnHead = !isOutside && !isNear && this.eyes.distanceLeft < IN_HEAD;
        return this.people.show(isNear ? null : { place: sight.eye, isInOwnHead });
    }

    /** The points change when the dart sticks, and not while it flies. */
    private writeScores(): void {
        const { state, throwing } = this;
        if (state === null) {
            this.slate.write([], null);
        } else if (throwing === null || throwing.arm.sinceRelease >= FLIGHT_SECONDS) {
            this.slate.write(state.left, state.winner === null ? state.player : null);
        }
    }

    private showSight(): void {
        const { canAim } = this;
        this.sight.setEnabled(canAim);
        if (canAim) {
            const { right, up } = this.ownBody.aim;
            this.sight.position.set(toScene(-right / 1000), toScene(BULL_HEIGHT + up / 1000), toScene(BOARD_Z + 0.004));
        }
    }
}

function toCamera({ eye, yaw, pitch, fieldOfView }: Sight): Parameters<CueCamera["follow"]>[1] {
    return { x: toScene(eye.x), y: toScene(eye.y), z: toScene(eye.z), heading: yaw, pitch, fieldOfView };
}

/** In screen heights, so that a flick is as long on every screen. */
function markOf({ clientX, clientY, timeStamp }: PointerEvent): HandMark {
    return { x: clientX / window.innerHeight, y: clientY / window.innerHeight, timeMs: timeStamp };
}
