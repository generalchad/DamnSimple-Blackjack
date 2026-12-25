import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { BlackjackGame } from "../../game/BlackjackGame";
import { GameState } from "../../game/GameState";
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
import { ChipMeshes, FELT_CLEARANCE } from "./ChipMeshes";

/** How quickly a hand's chips catch up when the hand moves: the time to close most of the gap. */
const GLIDE_SECONDS = 0.09;
/** Chips this close to their spot, in scene units, are put exactly on it and then rest. */
const REST_DISTANCE = 0.0005;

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
    private readonly chips: ChipMeshes;
    private readonly groups = new Map<number, BetGroup>();
    private readonly frameObserver: Observer<Scene>;
    private pendingBet = 0;

    constructor(root: TransformNode, game: BlackjackGame, anchors: HandAnchorSource) {
        const scene = root.getScene();
        this.scene = scene;
        this.root = root;
        this.game = game;
        this.anchors = anchors;
        this.chips = new ChipMeshes(scene);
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
        this.chips.dispose();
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
        const placements = layoutHandBets(bets);
        this.chips.place(placements, node);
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
}

function sameBets(a: HandBets, b: HandBets): boolean {
    return a.stake === b.stake && a.winnings === b.winnings && a.insurance === b.insurance;
}
