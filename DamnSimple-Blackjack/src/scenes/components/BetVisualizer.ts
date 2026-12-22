import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "../../Constants";
import { BlackjackGame } from "../../game/BlackjackGame";
import { GameState } from "../../game/GameState";
import { ChipDenomination } from "../../ui/BetChips";
import { paintChipFace } from "../../ui/ChipArt";
import { Theme } from "../../ui/Theme";
import {
    HandAnchor,
    HandAnchorSource,
    HandBets,
    betSpotForHand,
    fitToRoom,
    handBets,
    layoutHalfWidth,
    layoutHandBets,
    projectOntoFelt,
    roomForHand,
} from "./BetLayout";

/** Pixels across one chip face; the texture holds the face and, beside it, the chip's edge. */
const FACE_PIXELS = 256;
const EDGE_INSERTS = 6;
const CHIP_TESSELLATION = 40;
/** How quickly a hand's chips catch up when the hand moves: the time to close most of the gap. */
const GLIDE_SECONDS = 0.09;
/** Chips this close to their spot, in scene units, are put exactly on it and then rest. */
const REST_DISTANCE = 0.0005;
/** Lifts the chips off the felt so the two never fight over the same depth. */
const FELT_CLEARANCE = 0.002;

/** One hand's chips on the felt, kept until its bets change. */
interface BetGroup {
    node: TransformNode;
    bets: HandBets;
    /** Half the width of the chips as laid out at full size. */
    halfWidth: number;
    /** False until the chips first reach their spot; they appear there rather than slide in. */
    placed: boolean;
}

/** One hand's bets and where its cards are, for one frame. */
interface BetSeat {
    bets: HandBets;
    anchor: HandAnchor;
}

/**
 * Draws each hand's stake, winnings and insurance as chip stacks on the felt. It only reads the
 * model: every frame it compares what the hands hold with what it drew, and redraws a hand only
 * when its bets change. Where the chips go is `BetLayout`'s decision.
 */
export class BetVisualizer {
    private readonly scene: Scene;
    private readonly root: TransformNode;
    private readonly game: BlackjackGame;
    private readonly anchors: HandAnchorSource;
    private readonly templates = new Map<number, Mesh>();
    private readonly groups = new Map<number, BetGroup>();
    private readonly frameObserver: Observer<Scene>;
    private pendingBet = 0;

    constructor(root: TransformNode, game: BlackjackGame, anchors: HandAnchorSource) {
        const scene = root.getScene();
        this.scene = scene;
        this.root = root;
        this.game = game;
        this.anchors = anchors;
        this.frameObserver = scene.onBeforeRenderObservable.add(() => this.followBets());
    }

    /** Shows the bet the player is building on the betting panel, before the round holds it. */
    public setPendingBet(amount: number): void {
        this.pendingBet = amount;
    }

    public dispose(): void {
        this.scene.onBeforeRenderObservable.remove(this.frameObserver);
        this.groups.forEach((group) => this.disposeGroup(group));
        this.groups.clear();
        this.templates.forEach((template) => {
            template.material?.dispose(false, true);
            template.dispose();
        });
        this.templates.clear();
    }

    private followBets(): void {
        const seats = this.currentSeats();
        const camera = this.cameraAtTable();
        const onFelt = seats.map((seat) => projectOntoFelt(seat.anchor, camera));

        this.groups.forEach((group, index) => {
            if (index >= seats.length) {
                this.disposeGroup(group);
                this.groups.delete(index);
            }
        });

        // Every hand shrinks by the same amount, so a chip is the same size wherever it sits.
        const groups = seats.map((seat, index) => this.groupWithBets(index, seat.bets));
        const fit = Math.min(
            1,
            ...groups.map((group, index) =>
                fitToRoom(group.halfWidth, onFelt[index].scale, roomForHand(onFelt, index)),
            ),
        );
        groups.forEach((group, index) => {
            const spot = betSpotForHand(onFelt[index], fit);
            this.glide(group, new Vector3(spot.x, FELT_CLEARANCE, spot.z), spot.scale);
        });
    }

    /** Where the camera is, measured from the table as the hands are. */
    private cameraAtTable(): Vector3 {
        const camera = this.scene.activeCamera;
        return camera === null
            ? Vector3.Zero()
            : Vector3.TransformCoordinates(camera.globalPosition, Matrix.Invert(this.root.getWorldMatrix()));
    }

    /** The hands on the table this frame: the panel's bet while betting, then each hand's bets. */
    private currentSeats(): BetSeat[] {
        const state = this.game.getGameState();
        if (state === GameState.Initial) {
            return [];
        }
        if (state === GameState.Betting) {
            return [{ bets: handBets(this.pendingBet, null), anchor: this.anchors.getSeatAnchor() }];
        }
        const insurance = this.game.getInsuranceBetAmount();
        const seats: BetSeat[] = [];
        this.game.getPlayerHands().forEach((hand, index) => {
            const anchor = this.anchors.getPlayerHandAnchor(index);
            if (anchor) {
                // Insurance is only offered while the round has its first hand alone.
                const bets = handBets(hand.bet, this.game.getSettledPayout(index), index === 0 ? insurance : 0);
                seats.push({ bets, anchor });
            }
        });
        return seats;
    }

    /** The hand's chips, rebuilt only if its bets changed since the last frame. */
    private groupWithBets(index: number, bets: HandBets): BetGroup {
        const existing = this.groups.get(index);
        if (existing && sameBets(existing.bets, bets)) {
            return existing;
        }
        const node = existing?.node ?? new TransformNode(`betSpot${index}`, this.scene);
        node.parent = this.root;
        node.getChildMeshes().forEach((chip) => chip.dispose());
        const placements = layoutHandBets(bets);
        placements.forEach((placement, chipIndex) => {
            const chip = this.templateFor(placement.denomination).clone(`betChip${index}_${chipIndex}`, node);
            chip.position.set(placement.x, placement.y, placement.z);
            chip.setEnabled(true);
        });
        const group = { node, bets, halfWidth: layoutHalfWidth(placements), placed: existing?.placed ?? false };
        this.groups.set(index, group);
        return group;
    }

    /** Eases a hand's chips toward their spot and rests them on it. Chips that have just appeared start there. */
    private glide(group: BetGroup, target: Vector3, scale: number): void {
        const node = group.node;
        const isClose =
            Vector3.Distance(node.position, target) < REST_DISTANCE && Math.abs(node.scaling.x - scale) < REST_DISTANCE;
        if (!group.placed || isClose) {
            if (node.position.equals(target) && node.scaling.x === scale) {
                return;
            }
            node.position.copyFrom(target);
            node.scaling.setAll(scale);
            group.placed = true;
            return;
        }
        const seconds = this.scene.getEngine().getDeltaTime() / 1000;
        const blend = 1 - Math.exp(-seconds / GLIDE_SECONDS);
        node.position = Vector3.Lerp(node.position, target, blend);
        node.scaling.setAll(node.scaling.x + (scale - node.scaling.x) * blend);
    }

    private disposeGroup(group: BetGroup): void {
        group.node.dispose();
    }

    /** One hidden chip of each value; every chip on the felt is a clone sharing its mesh and material. */
    private templateFor(denomination: ChipDenomination): Mesh {
        const cached = this.templates.get(denomination.value);
        if (cached) {
            return cached;
        }
        // The cylinder's caps run u along +X, which the top-down camera shows leftward; reading u
        // backwards keeps the printed value from appearing mirrored.
        const face = new Vector4(0.5, 0, 0, 1);
        const edge = new Vector4(0.5, 0, 1, 1);
        const template = MeshBuilder.CreateCylinder(
            `chipTemplate${denomination.value}`,
            {
                diameter: CHIP_DIAMETER,
                height: CHIP_THICKNESS,
                tessellation: CHIP_TESSELLATION,
                faceUV: [face, edge, face],
            },
            this.scene,
        );
        template.material = this.createChipMaterial(denomination);
        template.isPickable = false;
        template.setEnabled(false);
        this.templates.set(denomination.value, template);
        return template;
    }

    private createChipMaterial(denomination: ChipDenomination): StandardMaterial {
        const texture = new DynamicTexture(
            `chipTexture${denomination.value}`,
            { width: FACE_PIXELS * 2, height: FACE_PIXELS },
            this.scene,
            true,
        );
        // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
        const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
        paintChipFace(ctx, FACE_PIXELS / 2, FACE_PIXELS / 2 - 1, denomination);
        paintChipEdge(ctx, denomination);
        texture.update(false);

        const material = new StandardMaterial(`chipMaterial${denomination.value}`, this.scene);
        material.diffuseTexture = texture;
        material.specularColor = Color3.FromHexString(Theme.color.lamp).scale(0.12);
        return material;
    }
}

/** Paints the right half of the chip texture: the rim seen side-on, wrapped round the chip. */
function paintChipEdge(ctx: CanvasRenderingContext2D, denomination: ChipDenomination): void {
    ctx.fillStyle = denomination.face;
    ctx.fillRect(FACE_PIXELS, 0, FACE_PIXELS, FACE_PIXELS);
    const slot = FACE_PIXELS / EDGE_INSERTS;
    ctx.fillStyle = denomination.trim;
    for (let i = 0; i < EDGE_INSERTS; i++) {
        ctx.fillRect(FACE_PIXELS + i * slot + slot * 0.3, 0, slot * 0.4, FACE_PIXELS);
    }
}

function sameBets(a: HandBets, b: HandBets): boolean {
    return a.stake === b.stake && a.winnings === b.winnings && a.insurance === b.insurance;
}
