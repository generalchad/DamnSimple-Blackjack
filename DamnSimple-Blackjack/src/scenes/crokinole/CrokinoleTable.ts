import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import type { FlatMotion } from "../../casino/motion/FlatMotion";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import {
    DISC_RADIUS,
    distanceFromMiddle,
    EDGE_RADIUS,
    PEG_PLACES,
    PEG_RADIUS,
    sideOf,
    startNear,
} from "../../games/crokinole/rules/CrokinoleBoard";
import type { CrokinoleMove, CrokinoleState } from "../../games/crokinole/rules/CrokinoleEngine";
import type { CrokinoleRules } from "../../games/crokinole/rules/CrokinoleRules";
import { Disc, isFreeStart, startFlick } from "../../games/crokinole/rules/CrokinoleShot";
import { swayAt } from "../../games/HandSway";
import type { ShownMove } from "../../games/MatchSession";
import type { BoardCommand, BoardControls, ScreenCover } from "../../ui/MatchView";
import { AimLine } from "../cues/AimLine";
import { CueControl } from "../cues/CueControl";
import { findFirstHit } from "../cues/FirstHit";
import { FloorKit, toScene } from "../floor/FloorKit";
import { createTableMaterials } from "../floor/RoundEndedTable";
import { BoardStand } from "../matches/BoardStand";
import type { BoardHooks, MatchBoard } from "../matches/MatchBoard";
import { buildCrokinoleTable, CROKINOLE_HEIGHT, DITCH_RADIUS } from "./BoardTableModel";

const DISC_HEIGHT = 0.009;
/** The first player's discs are red, and the second's are black. */
const DISC_COLORS = ["#B3262B", "#211F22"];
/** What the panels leave of the screen shows this much of the table: the board and most of its ditch. */
const VIEW_SIZE = 0.75;
const GRAB_REACH = 0.045;
const FARTHEST_LOOK = 0.62;
/** How far one press of a key slides the disc along the line, in metres. */
const SLIDE_STEP = 0.012;
const REST_SECONDS = 0.35;
/** Time to look at the board before it is cleared for the next round. */
const ROUND_SECONDS = 2.2;
/** Reaches the middle, and hits a disc away. */
const STARTING_POWERS = { empty: 30, target: 45 };
/** How far the finger sways to each side, in radians. A shot at the hole may be off by less than half of this. */
const SWAY = 0.09;
const PEGS = PEG_PLACES.map((position) => ({ position, radius: PEG_RADIUS }));

interface ShownFlick {
    readonly motion: FlatMotion;
    readonly owners: readonly number[];
    readonly restSeconds: number;
    seconds: number;
    rested: number;
}

function unit({ x, z }: FlatVector): FlatVector {
    const size = Math.hypot(x, z);
    return { x: x / size, z: z / size };
}

/** A crokinole board on its table, with everyone's discs. */
export class CrokinoleTable implements MatchBoard<CrokinoleState, CrokinoleMove, CrokinoleRules> {
    private readonly stand: BoardStand;
    private readonly colors: readonly StandardMaterial[];
    private readonly discs: Mesh[] = [];
    private readonly line: AimLine;
    private readonly control: CueControl;
    private state: CrokinoleState | null = null;
    private player: number | null = null;
    private place: FlatVector | null = null;
    private flick: ShownFlick | null = null;
    private swaySeconds = 0;

    constructor(
        private readonly kit: FloorKit,
        private readonly hooks: BoardHooks<CrokinoleMove>,
    ) {
        const { space } = STATION_KINDS.crokinole;
        if (space.shape !== "table") {
            throw new Error("Crokinole is played at a table.");
        }
        this.stand = new BoardStand(kit, "crokinole", CROKINOLE_HEIGHT);
        const size = { reach: (space.length - space.depth) / 2, radius: space.depth / 2 };
        this.stand.lightUp(buildCrokinoleTable(kit, size, createTableMaterials(kit)));
        this.colors = DISC_COLORS.map((color, owner) =>
            kit.material(`crokinoleDisc${owner}`, { color, glow: 0.22, shine: 0.4 }),
        );
        this.line = kit.own(new AimLine(this.stand.surface));
        this.control = kit.own(
            new CueControl(this.stand.surface, {
                origin: () => this.place,
                canPickUp: ({ x, z }) =>
                    this.place !== null && Math.hypot(x - this.place.x, z - this.place.z) < GRAB_REACH,
                onDrag: (spot) => this.slideTo(spot),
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

    public get controls(): BoardControls {
        return {
            act: "Shoot",
            canAct: true,
            arrows: { left: "◀", right: "▶", down: "−", up: "+" },
            extra: null,
            power: this.control.powerShare,
            spin: null,
        };
    }

    public get task(): string | null {
        const { state } = this;
        if (state === null) {
            return null;
        }
        const left = state.discsLeft[state.player];
        return `Your turn, ${left} disc${left === 1 ? "" : "s"} left`;
    }

    public get isMoving(): boolean {
        return this.flick !== null;
    }

    public setPlayer(player: number | null): void {
        if (player !== this.player) {
            this.player = player;
            this.getReady();
        }
    }

    public show(state: CrokinoleState | null): void {
        const isSame = state === this.state;
        this.state = state;
        this.flick = null;
        if (!isSame) {
            this.getReady();
        }
        this.draw();
    }

    /** Puts a disc on the line for the player, aimed at something worth hitting. */
    private getReady(): void {
        const { state, player } = this;
        this.place = null;
        if (state === null || player === null || state.isOver || state.player !== player) {
            return;
        }
        const side = sideOf(player);
        const target = state.discs.find(({ owner }) => owner !== player);
        this.place = startNear({ x: (target?.x ?? 0) * 0.5, z: side }, player);
        this.control.pointAt(target ?? { x: 0, z: 0 });
        this.control.setPower(target === undefined ? STARTING_POWERS.empty : STARTING_POWERS.target);
    }

    public play({ before, move }: ShownMove<CrokinoleState, CrokinoleMove>): void {
        this.place = null;
        this.line.hide();
        const isLast = before.discsLeft.reduce((sum, left) => sum + left, 0) === 1;
        this.flick = {
            motion: startFlick(before.discs, move),
            owners: [...before.discs.map(({ owner }) => owner), before.player],
            restSeconds: isLast ? ROUND_SECONDS : REST_SECONDS,
            seconds: 0,
            rested: 0,
        };
        this.state = null;
        this.showMotion(this.flick);
    }

    /** The session shows the match as it is after the move as soon as nothing moves any more. */
    public finish(): void {
        this.flick = null;
    }

    public setOpen(isOpen: boolean): void {
        if (isOpen !== this.control.isOpen) {
            this.control.setOpen(isOpen);
            this.draw();
        }
    }

    public run(command: BoardCommand): void {
        if (command.action === "nudge") {
            const { place, player } = this;
            if (place !== null && player !== null) {
                // The player's right is toward -X for the first player, and +X for the one across.
                const { x } = place;
                this.slideTo({ x: x - command.right * sideOf(player) * SLIDE_STEP, z: place.z });
            }
        } else {
            this.control.run(command);
        }
        this.draw();
    }

    private slideTo(spot: FlatVector): void {
        const { state, player } = this;
        if (state === null || player === null) {
            return;
        }
        const place = startNear(spot, player);
        if (isFreeStart(state.discs, place)) {
            this.place = place;
        }
    }

    private shoot(): void {
        const { place, control, state } = this;
        if (control.isOpen && place !== null && state !== null && isFreeStart(state.discs, place)) {
            this.hooks.onMove({ place, aim: this.aim, power: control.power });
        }
    }

    /** Where the player aims, as far as their finger holds still. */
    private get aim(): FlatVector {
        const { x, z } = this.control.aim;
        const off = swayAt(this.swaySeconds, SWAY).right;
        return { x: x + z * off, z: z - x * off };
    }

    private draw(): void {
        if (this.flick !== null) {
            return;
        }
        const { state, place, player, control } = this;
        const isAiming = control.isOpen && state !== null && place !== null && player !== null;
        const own: Disc[] = isAiming ? [{ ...place, owner: player }] : [];
        this.layDiscs([...(state?.discs ?? []), ...own]);
        if (!isAiming) {
            this.line.hide();
            return;
        }
        const things = [...state.discs.map((position) => ({ position, radius: DISC_RADIUS })), ...PEGS];
        const shot = { position: place, radius: DISC_RADIUS };
        const aim = unit(this.aim);
        this.line.show(shot, aim, findFirstHit(shot, aim, things, FARTHEST_LOOK));
    }

    private layDiscs(discs: readonly (Disc | null)[]): void {
        while (this.discs.length < discs.length) {
            this.discs.push(this.createDisc());
        }
        this.discs.forEach((mesh, index) => {
            const disc = discs[index] ?? null;
            mesh.setEnabled(disc !== null);
            if (disc !== null) {
                const distance = distanceFromMiddle(disc);
                const isInDitch = distance > EDGE_RADIUS;
                // The rail of the board stops a disc that slid off.
                const share = isInDitch ? Math.min(1, (DITCH_RADIUS - DISC_RADIUS) / distance) : 1;
                const height = isInDitch ? -DISC_HEIGHT / 2 : DISC_HEIGHT / 2;
                mesh.position.set(toScene(disc.x * share), toScene(height), toScene(disc.z * share));
                mesh.material = this.colors[disc.owner];
            }
        });
    }

    private createDisc(): Mesh {
        const mesh = this.kit.own(
            MeshBuilder.CreateCylinder(
                "crokinoleDisc",
                { height: toScene(DISC_HEIGHT), diameter: toScene(DISC_RADIUS * 2), tessellation: 32 },
                this.kit.scene,
            ),
        );
        mesh.parent = this.stand.surface;
        mesh.isPickable = false;
        return mesh;
    }

    private showMotion({ motion, owners }: ShownFlick): void {
        this.layDiscs(
            motion.pieces.map((piece, index) => (piece === null ? null : { ...piece.position, owner: owners[index] })),
        );
    }

    public update(seconds: number, cover: ScreenCover): void {
        const size = toScene(VIEW_SIZE);
        this.stand.frame({ width: size, depth: size }, cover, this.player === 1);
        this.swaySeconds += seconds;
        const { flick } = this;
        if (flick === null) {
            if (this.control.isOpen) {
                this.draw();
            }
            return;
        }
        flick.seconds += seconds;
        while (flick.motion.seconds < flick.seconds && !flick.motion.isAtRest) {
            flick.motion.step();
        }
        this.showMotion(flick);
        if (flick.motion.isAtRest) {
            flick.rested += seconds;
            if (flick.rested >= flick.restSeconds) {
                this.finish();
            }
        }
    }
}
