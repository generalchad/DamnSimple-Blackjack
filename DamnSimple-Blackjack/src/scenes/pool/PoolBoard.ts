import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { ShownMove } from "../../games/MatchSession";
import { PoolRules, tableFor } from "../../games/pool/rules/PoolRules";
import { MOST_SPIN, startShot } from "../../games/pool/rules/PoolShot";
import { ballsOn, canPlaceCueBall, mustCall, PoolMove, PoolState, withCueBall } from "../../games/pool/rules/PoolState";
import type { PoolTable } from "../../games/pool/rules/PoolTable";
import { describeTask } from "../../games/pool/rules/PoolText";
import type { BoardCommand, BoardControls, ScreenCover } from "../../ui/MatchView";
import { Theme } from "../../ui/Theme";
import { AimLine } from "../cues/AimLine";
import { CueControl } from "../cues/CueControl";
import { CueStick } from "../cues/CueStick";
import { distanceToEdge, findFirstHit } from "../cues/FirstHit";
import { FloorKit, toScene } from "../floor/FloorKit";
import { createTableMaterials, FELT_HEIGHT } from "../floor/RoundEndedTable";
import { BoardStand } from "../matches/BoardStand";
import type { BoardHooks, MatchBoard } from "../matches/MatchBoard";
import { PoolBalls } from "./PoolBalls";
import { buildPoolTable, RAIL_WIDTH } from "./PoolTableModel";

/** The cue swings for this long before the balls move. */
const SWING_SECONDS = 0.24;
/** The table goes on standing still for a moment after the last ball stops. */
const REST_SECONDS = 0.25;
/** Where on the ball the farthest spin strikes, as a share of its radius. */
const SPIN_REACH = 0.5;
/** How near a press has to be to pick up the cue ball or to choose a pocket, in metres. */
const GRAB_REACH = 0.07;
const POCKET_REACH = 0.13;

interface ShownShot {
    readonly run: ReturnType<typeof startShot>;
    readonly move: PoolMove;
    readonly from: FlatVector;
    /** Time since the cue began to swing. */
    seconds: number;
    restSeconds: number;
}

/** A pool table with its balls and the player's cue, for every game that is played on one. */
export class PoolBoard implements MatchBoard<PoolState, PoolMove, PoolRules> {
    private readonly stand: BoardStand;
    private readonly models = new Map<PoolTable, readonly Mesh[]>();
    private readonly materials;
    private readonly cue: CueStick;
    private readonly line: AimLine;
    private readonly control: CueControl;
    private readonly pocketRing: Mesh;
    private balls: { readonly set: PoolBalls; readonly game: PoolRules["game"] } | null = null;
    private state: PoolState | null = null;
    private rules: PoolRules | null = null;
    private shot: ShownShot | null = null;
    /** The player's choices for the shot that they are about to make. */
    private place: FlatVector | null = null;
    private pocket: number | null = null;
    private spin = { right: 0, up: 0 };

    constructor(
        private readonly kit: FloorKit,
        private readonly hooks: BoardHooks<PoolMove>,
    ) {
        this.materials = createTableMaterials(kit);
        this.stand = new BoardStand(kit, "pool", FELT_HEIGHT);
        this.cue = kit.own(new CueStick(this.stand.surface));
        this.line = kit.own(new AimLine(this.stand.surface));
        this.pocketRing = kit.own(
            MeshBuilder.CreateTorus("calledPocket", { diameter: 1, thickness: 0.09, tessellation: 40 }, kit.scene),
        );
        this.pocketRing.parent = this.stand.surface;
        this.pocketRing.isPickable = false;
        this.pocketRing.material = kit.material("calledPocket", { color: Theme.color.neon, glow: 1 });
        this.pocketRing.setEnabled(false);
        this.control = kit.own(
            new CueControl(this.stand.surface, {
                origin: () => this.cueBall,
                canPickUp: (spot) => this.canPickUp(spot),
                onDrag: (spot) => this.dragCueBall(spot),
                takesPress: (spot) => this.choosePocketAt(spot),
                onChange: () => {
                    this.draw();
                    this.hooks.onChange();
                },
                onShoot: () => this.shoot(),
            }),
        );
    }

    public get camera(): UniversalCamera {
        return this.stand.camera;
    }

    public setPlayer(): void {
        // Everyone sees a pool table from the same side.
    }

    private get table(): PoolTable | null {
        return this.rules && tableFor(this.rules);
    }

    private get cueBall(): FlatVector | null {
        return this.place ?? this.state?.balls[0] ?? null;
    }

    private get hasToCall(): boolean {
        const { state, rules } = this;
        return state !== null && rules !== null && state.winner === null && mustCall(state, rules);
    }

    public get controls(): BoardControls {
        return {
            act: "Shoot",
            canAct: !this.hasToCall || this.pocket !== null,
            arrows: { left: "◀", right: "▶", down: "−", up: "+" },
            extra: this.hasToCall ? "Next Pocket" : null,
            power: this.control.powerShare,
            spin: { right: this.spin.right / MOST_SPIN, up: this.spin.up / MOST_SPIN },
        };
    }

    public get task(): string | null {
        return this.state && describeTask(this.state, this.hasToCall, this.pocket);
    }

    public get isMoving(): boolean {
        return this.shot !== null;
    }

    public show(state: PoolState | null, rules: PoolRules): void {
        const isSame = state === this.state;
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
        this.draw();
    }

    private forgetChoices(): void {
        this.place = null;
        this.pocket = null;
        this.spin = { right: 0, up: 0 };
        this.aimAtFirst();
    }

    /** Points the cue at a ball that the player may hit, so that nobody starts by looking for it. */
    private aimAtFirst(): void {
        const { state, rules, cueBall } = this;
        if (state === null || rules === null || cueBall === null || state.winner !== null) {
            return;
        }
        const distance = (ball: number): number => {
            const { x, z } = state.balls[ball]!;
            return Math.hypot(x - cueBall.x, z - cueBall.z);
        };
        const [nearest] = ballsOn(state, rules).sort((one, other) => distance(one) - distance(other));
        this.control.pointAt(state.balls[nearest]!);
        this.control.setPower(state.isBreak ? 90 : 35);
    }

    /** Puts out the table and the balls for a game, which come in two sizes. */
    private useRules(rules: PoolRules): void {
        this.rules = rules;
        const table = tableFor(rules);
        if (!this.models.has(table)) {
            const meshes = buildPoolTable(this.kit, table, this.materials);
            this.models.set(table, meshes);
            this.stand.lightUp([...this.models.values()].flat());
        }
        for (const [known, meshes] of this.models) {
            meshes.forEach((mesh) => mesh.setEnabled(known === table));
        }
        if (this.balls?.game !== rules.game) {
            this.balls?.set.dispose();
            const count = rules.game === "nine-ball" ? 10 : 16;
            const set = this.kit.own(new PoolBalls(this.stand.surface, table, rules.game === "blackball", count));
            this.balls = { set, game: rules.game };
        }
    }

    public play({ before, after, move }: ShownMove<PoolState, PoolMove>, rules: PoolRules): void {
        this.useRules(rules);
        const placed = withCueBall(before, rules, move.place) ?? before;
        this.state = after;
        this.forgetChoices();
        this.balls?.set.lay(placed.balls);
        this.line.hide();
        const run = startShot(tableFor(rules), placed.balls, move);
        this.shot = { run, move, from: placed.balls[0]!, seconds: 0, restSeconds: 0 };
        this.showPocket(move.pocket);
    }

    public finish(): void {
        if (this.shot !== null) {
            this.shot = null;
            this.layBalls();
        }
    }

    public setOpen(isOpen: boolean): void {
        if (isOpen !== this.control.isOpen) {
            this.control.setOpen(isOpen);
            this.draw();
        }
    }

    public run(command: BoardCommand): void {
        if (command.action === "nudge") {
            this.setSpin(this.spin.right + command.right, this.spin.up + command.up);
        } else if (command.action === "spin") {
            this.setSpin(Math.round(command.right * MOST_SPIN), Math.round(command.up * MOST_SPIN));
        } else if (command.action === "extra") {
            this.pocket = ((this.pocket ?? -1) + 1) % (this.table?.surface.pockets.length ?? 1);
        } else {
            this.control.run(command);
        }
        this.draw();
    }

    private setSpin(right: number, up: number): void {
        // A cue that strikes too near the edge slips off.
        const size = Math.hypot(right, up);
        const share = size > MOST_SPIN ? MOST_SPIN / size : 1;
        this.spin = { right: Math.trunc(right * share), up: Math.trunc(up * share) };
    }

    private canPickUp({ x, z }: FlatVector): boolean {
        const { state, cueBall } = this;
        const isFree = state !== null && state.cueBall !== "none";
        return isFree && cueBall !== null && Math.hypot(x - cueBall.x, z - cueBall.z) < GRAB_REACH;
    }

    private dragCueBall(spot: FlatVector): void {
        const { state, rules } = this;
        if (state !== null && rules !== null && canPlaceCueBall(state, rules, spot)) {
            this.place = spot;
            this.layBalls();
        }
    }

    private choosePocketAt({ x, z }: FlatVector): boolean {
        const pockets = this.hasToCall ? (this.table?.surface.pockets ?? []) : [];
        const pocket = pockets.findIndex(({ position }) => Math.hypot(position.x - x, position.z - z) < POCKET_REACH);
        if (pocket !== -1) {
            this.pocket = pocket;
        }
        return pocket !== -1;
    }

    private shoot(): void {
        if (this.control.isOpen && this.controls.canAct) {
            const { aim, power } = this.control;
            const { right: side, up: follow } = this.spin;
            this.hooks.onMove({ aim, power, follow, side, place: this.place, pocket: this.pocket });
        }
    }

    private draw(): void {
        const { state, table, cueBall, control } = this;
        if (!control.isOpen || state === null || table === null || cueBall === null || this.shot !== null) {
            this.cue.hide();
            this.line.hide();
            this.showPocket(null);
            return;
        }
        const { aim } = control;
        const { cueBallRadius, ballRadius, length, width } = table;
        this.showCue(cueBall, aim, control.powerShare * 0.6, this.spin);
        const others = state.balls.map((position, ball) =>
            position === null || ball === 0 ? null : { position, radius: ballRadius },
        );
        const farthest = distanceToEdge(cueBall, aim, length / 2 - cueBallRadius, width / 2 - cueBallRadius);
        const own = { position: cueBall, radius: cueBallRadius };
        this.line.show(own, aim, findFirstHit(own, aim, others, farthest));
        this.showPocket(this.hasToCall ? this.pocket : null);
    }

    private showCue(ball: FlatVector, way: FlatVector, pull: number, spin: { right: number; up: number }): void {
        const radius = this.table!.cueBallRadius;
        const step = (radius * SPIN_REACH) / MOST_SPIN;
        this.cue.show(ball, way, radius, pull, { right: spin.right * step, up: spin.up * step });
    }

    private showPocket(pocket: number | null): void {
        this.pocketRing.setEnabled(pocket !== null);
        const place = pocket === null ? undefined : this.table?.surface.pockets[pocket];
        if (place !== undefined) {
            this.pocketRing.position.set(toScene(place.position.x), toScene(0.05), toScene(place.position.z));
            this.pocketRing.scaling.setAll(toScene((place.radius + 0.022) * 2));
        }
    }

    public update(seconds: number, cover: ScreenCover): void {
        this.frame(cover);
        this.balls?.set.update(seconds);
        if (this.shot !== null) {
            this.follow(this.shot, seconds);
        }
    }

    private follow(shot: ShownShot, seconds: number): void {
        const { run, move, from } = shot;
        shot.seconds += seconds;
        if (shot.seconds < SWING_SECONDS) {
            const share = shot.seconds / SWING_SECONDS;
            const size = Math.hypot(move.aim.x, move.aim.z);
            const way = { x: move.aim.x / size, z: move.aim.z / size };
            const spin = { right: move.side, up: move.follow };
            this.showCue(from, way, (move.power / 100) * (1 - share * share), spin);
            return;
        }
        this.cue.hide();
        const due = shot.seconds - SWING_SECONDS;
        while (run.motion.seconds < due && !run.motion.isAtRest) {
            for (const event of run.motion.step()) {
                if (event.kind === "pocket") {
                    const { position } = this.table!.surface.pockets[event.pocket];
                    this.balls?.set.drop(run.balls[event.piece], position);
                }
            }
        }
        run.motion.pieces.forEach((piece, index) => {
            if (piece !== null) {
                this.balls?.set.roll(run.balls[index], piece.position);
            }
        });
        if (run.motion.isAtRest) {
            shot.restSeconds += seconds;
            if (shot.restSeconds >= REST_SECONDS) {
                this.finish();
            }
        }
    }

    private frame(cover: ScreenCover): void {
        const { table } = this;
        if (table === null) {
            return;
        }
        const margin = RAIL_WIDTH + 0.03;
        const bounds = { width: toScene(table.length + margin * 2), depth: toScene(table.width + margin * 2) };
        this.stand.frame(bounds, cover);
    }
}
