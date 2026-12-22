import { PointerEventTypes, PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";
import { Card, Rank, Suit } from "../../game/Card";
import { Constants, DEFAULT_QUALITY_LEVEL, QualityLevel } from "../../Constants";
import { PublicTableSnapshot, TableEvent } from "../../multiplayer/Protocol";
import { Logger } from "../../utils/Logger";
import { CardAnimator } from "./CardAnimator";
import { FACE_DOWN_FLAT_QUAT, FACE_UP_FLAT_QUAT, QUATERNION_EPSILON } from "./CardLayout";
import { CardMeshFactory } from "./CardMeshFactory";
import { CardTextureCache } from "./CardTextureCache";
import { deckStackHeight } from "./DeckStack";
import { CardTarget, CardView, ModelChange, MultiSeatModel } from "./MultiSeatModel";
import { CATCH_UP_LAG_MS, DEAL_CADENCE_MS, maxPendingDealQueueMs, shouldSnapOnTableEvent } from "./OnlineEventPacer";
import { Footprint2D, computeSplitIndicatorBounds } from "./SeatArcLayout";

export { CATCH_UP_LAG_MS, DEAL_CADENCE_MS };

const DECK_TOP_CLEARANCE = 0.004;
const POSITION_EPSILON = 0.001;
const SCALE_EPSILON = 0.001;
const SPLIT_TAP_TARGET_HEIGHT = 0.1;
const SPLIT_TAP_TARGET_LIFT = 0.08;
const LAYOUT_DURATION_MS = Constants.SPLIT_CARD_ANIM_DURATION_MS;
const TAP_TARGET_MATERIAL_NAME = "multiSeatSplitTapMaterial";

/** Renders the cards of a multi-seat table from public snapshots and ordered events. */
export class MultiSeatCardVisualizer {
    private readonly scene: Scene;
    private readonly root: TransformNode;
    private readonly deckPositionXZ: Vector3;
    private readonly model: MultiSeatModel = new MultiSeatModel();
    private readonly textureCache: CardTextureCache;
    private readonly meshFactory: CardMeshFactory;
    private readonly animator: CardAnimator;
    private readonly cardMeshes: Map<string, Mesh> = new Map();
    private readonly facedCards: Set<string> = new Set();
    private readonly pendingDeals: Map<string, ReturnType<typeof setTimeout>> = new Map();
    private readonly dealingCards: Set<string> = new Set();
    private readonly flippingCards: Set<string> = new Set();
    private readonly tapTargets: Map<number, Mesh> = new Map();
    private readonly tapTargetSeats: Map<Mesh, number> = new Map();
    private tapMaterial: StandardMaterial | null = null;
    private pointerObserver: Nullable<Observer<PointerInfo>> = null;
    private expandedNeighborSeat: number | null = null;
    private qualityLevel: QualityLevel = DEFAULT_QUALITY_LEVEL;
    private nextDealStartMs = 0;
    private animationEpoch = 0;
    private faceLoadEpoch = 0;
    private readonly handleVisibilityChange = (): void => {
        this.snapAllToTargets();
    };

    constructor(root: TransformNode, deckPositionXZ: Vector3) {
        const scene = root.getScene();
        this.scene = scene;
        this.root = root;
        this.deckPositionXZ = deckPositionXZ.clone();
        this.textureCache = new CardTextureCache(scene);
        this.meshFactory = new CardMeshFactory(root, this.textureCache);
        this.animator = new CardAnimator(scene);

        this.pointerObserver = scene.onPointerObservable.add((pointerInfo) => {
            if (pointerInfo.type !== PointerEventTypes.POINTERTAP) {
                return;
            }
            const picked = pointerInfo.pickInfo?.pickedMesh;
            const seatIndex = picked ? this.tapTargetSeats.get(picked as Mesh) : undefined;
            // Once spread out, the cards no longer cover the original pile's tap target.
            if (seatIndex !== undefined || this.expandedNeighborSeat !== null) {
                this.toggleExpandedNeighborSeat(seatIndex ?? null);
            }
        });
        if (typeof document !== "undefined") {
            document.addEventListener("visibilitychange", this.handleVisibilityChange);
        }
    }

    /** Replaces the whole view from a snapshot and snaps every card to its resting pose. */
    public applySnapshot(snapshot: PublicTableSnapshot, localSeatIndex: number | null): void {
        this.animationEpoch++;
        this.cancelPendingDeals();
        this.dealingCards.clear();
        this.flippingCards.clear();
        this.animator.clear();
        this.expandedNeighborSeat = null;
        this.model.applySnapshot(snapshot, localSeatIndex);

        const currentCards = new Map<string, CardView>();
        for (const cardId of this.model.allCardIds()) {
            const card = this.model.findCard(cardId);
            if (card !== null) {
                currentCards.set(cardId, card);
            }
        }
        for (const cardId of [...this.cardMeshes.keys()]) {
            if (!currentCards.has(cardId)) {
                this.removeCard(cardId);
            }
        }
        for (const [cardId, card] of currentCards) {
            let mesh = this.cardMeshes.get(cardId);
            if (mesh !== undefined && !card.faceUp && this.facedCards.has(cardId)) {
                this.removeCard(cardId);
                mesh = undefined;
            }
            if (mesh === undefined) {
                mesh = this.createCardMeshForView(card);
                this.cardMeshes.set(cardId, mesh);
            } else if (card.faceUp && card.suit !== null && card.rank !== null && !this.facedCards.has(cardId)) {
                this.applyFace(cardId, mesh, card.suit, card.rank, true);
            }
        }
        this.snapAllToTargets();
    }

    /** A private assignment changes inspection targets without interrupting deals in flight. */
    public setViewer(seatIndex: number | null): void {
        this.model.localSeatIndex = seatIndex;
        if (this.expandedNeighborSeat !== null && this.expandedNeighborSeat === seatIndex) {
            this.toggleExpandedNeighborSeat(null);
        }
        this.updateSplitTapTargets();
    }

    /** Applies one ordered table event. Deals stagger; `forceSnap` and catch-up skip animation. */
    public applyEvent(event: TableEvent, forceSnap = false): void {
        const changes = this.model.applyEvent(event);
        let snap = forceSnap || shouldSnapOnTableEvent(event, changes, this.isDocumentHidden());
        this.processEventChanges(changes, snap);
        if (!snap && this.pendingDeals.size * DEAL_CADENCE_MS > maxPendingDealQueueMs(this.model.maxSeats)) {
            snap = true;
        }
        if (snap) {
            this.snapAllToTargets();
            return;
        }
        this.relayoutTargets();
        this.updateSplitTapTargets();
    }

    /** Resizes card face textures for a new quality level and reloads visible faces. */
    public setQualityLevel(level: QualityLevel): void {
        if (level === this.qualityLevel) {
            return;
        }
        this.qualityLevel = level;
        this.faceLoadEpoch++;
        this.textureCache.setQualityLevel(level);
        for (const [cardId, mesh] of this.cardMeshes) {
            const card = this.model.findCard(cardId);
            if (card === null || !card.faceUp || card.suit === null || card.rank === null) {
                continue;
            }
            this.applyFace(cardId, mesh, card.suit, card.rank, false, true);
        }
    }

    public getShoeCardsRemaining(): number {
        return this.model.shoeCardsRemaining;
    }

    public getExpandedNeighborSeat(): number | null {
        return this.expandedNeighborSeat;
    }

    /** Opens or closes a neighbour's split details; the local seat cannot expand. */
    public toggleExpandedNeighborSeat(seatIndex: number | null): void {
        if (seatIndex === null || seatIndex === this.model.localSeatIndex || seatIndex === this.expandedNeighborSeat) {
            this.expandedNeighborSeat = null;
        } else {
            this.expandedNeighborSeat = seatIndex;
        }
        if (this.isDocumentHidden()) {
            this.snapAllToTargets();
        } else {
            this.relayoutTargets();
        }
    }

    public getCardMesh(cardId: string): Mesh | undefined {
        return this.cardMeshes.get(cardId);
    }

    public getPendingDealCount(): number {
        return this.pendingDeals.size;
    }

    /** Removes every card and tap target. Card materials and textures stay loaded. */
    public clearTable(): void {
        this.animationEpoch++;
        this.faceLoadEpoch++;
        this.cancelPendingDeals();
        this.dealingCards.clear();
        this.flippingCards.clear();
        this.animator.clear();
        for (const mesh of this.cardMeshes.values()) {
            this.scene.stopAnimation(mesh);
            this.meshFactory.disposeCardMesh(mesh);
        }
        this.cardMeshes.clear();
        this.facedCards.clear();
        this.expandedNeighborSeat = null;
        for (const mesh of this.tapTargets.values()) {
            this.tapTargetSeats.delete(mesh);
            mesh.dispose();
        }
        this.tapTargets.clear();
        this.tapTargetSeats.clear();
        if (this.tapMaterial !== null) {
            this.tapMaterial.dispose();
            this.tapMaterial = null;
        }
        Logger.debug("[MultiSeatCards] Cleared table visuals.");
    }

    /** Removes listeners, observers, meshes, materials, and the off-screen cache container. */
    public dispose(): void {
        if (typeof document !== "undefined") {
            document.removeEventListener("visibilitychange", this.handleVisibilityChange);
        }
        if (this.pointerObserver !== null) {
            this.scene.onPointerObservable.remove(this.pointerObserver);
            this.pointerObserver = null;
        }
        this.clearTable();
        this.textureCache.dispose();
        this.meshFactory.disposeSharedMaterials();
        Logger.debug("[MultiSeatCards] Disposed.");
    }

    private processEventChanges(changes: ModelChange[], snap: boolean): void {
        const removedIds = new Set<string>();
        for (const change of changes) {
            if (change.kind === "removed") {
                for (const cardId of change.cardIds) {
                    removedIds.add(cardId);
                }
            }
        }
        for (const cardId of removedIds) {
            this.removeCard(cardId);
        }

        const targets = this.model.computeTargets(this.expandedNeighborSeat);
        for (const change of changes) {
            if (change.kind === "added") {
                const card = this.model.findCard(change.cardId);
                if (card === null) {
                    continue;
                }
                let mesh = this.cardMeshes.get(change.cardId);
                if (mesh === undefined) {
                    mesh = this.createCardMeshForView(card);
                    this.cardMeshes.set(change.cardId, mesh);
                }
                if (change.animate && !snap) {
                    this.preparePendingDeal(mesh);
                    this.schedulePendingDeal(change.cardId);
                } else if (!snap) {
                    const target = targets.get(change.cardId);
                    if (target !== undefined) {
                        this.snapMeshToTarget(mesh, target);
                    }
                }
            } else if (change.kind === "revealed") {
                const card = this.model.findCard(change.cardId);
                const mesh = this.cardMeshes.get(change.cardId);
                if (card === null || mesh === undefined || card.suit === null || card.rank === null) {
                    continue;
                }
                if (!this.facedCards.has(change.cardId)) {
                    this.applyFace(change.cardId, mesh, card.suit, card.rank, true);
                }
                if (!snap && !this.pendingDeals.has(change.cardId) && !this.dealingCards.has(change.cardId)) {
                    const target = targets.get(change.cardId);
                    if (target !== undefined) {
                        this.flippingCards.add(change.cardId);
                        void this.animator
                            .animateFlip(mesh, this.targetQuaternion(target))
                            .finally(() => this.flippingCards.delete(change.cardId));
                    }
                }
            }
        }
    }

    private createCardMeshForView(card: CardView): Mesh {
        if (card.faceUp && card.suit !== null && card.rank !== null) {
            const mesh = this.meshFactory.createCardMesh(new Card(card.suit, card.rank), `multiMat_${card.id}`);
            this.applyFace(card.id, mesh, card.suit, card.rank, false);
            return mesh;
        }
        return this.meshFactory.createHiddenCardMesh(card.id);
    }

    private applyFace(cardId: string, mesh: Mesh, suit: Suit, rank: Rank, _revealed: boolean, force = false): void {
        if (!force && this.facedCards.has(cardId)) {
            return;
        }
        this.facedCards.add(cardId);
        const epoch = this.faceLoadEpoch;
        const card = new Card(suit, rank);
        const apply = this.textureCache.getCardFaceMaterial(card).then((material) => {
            if (material !== null && epoch === this.faceLoadEpoch && !mesh.isDisposed()) {
                this.meshFactory.setCardFaceMaterial(mesh, material);
            }
        });
        void apply.catch((error: unknown) => {
            if (epoch !== this.faceLoadEpoch || mesh.isDisposed()) {
                return;
            }
            Logger.error(`[MultiSeatCards] Failed to load face for card ${cardId}:`, error);
            const errorMaterial = this.meshFactory.getOrCreateErrorMaterial(
                `errorMat_multiFace_${card.getCid()}`,
                new Color3(1, 0, 1),
                new Color3(0.5, 0, 0.5),
            );
            this.meshFactory.setCardFaceMaterial(mesh, errorMaterial);
        });
    }

    private removeCard(cardId: string): void {
        const timeoutId = this.pendingDeals.get(cardId);
        if (timeoutId !== undefined) {
            globalThis.clearTimeout(timeoutId);
            this.pendingDeals.delete(cardId);
            if (this.pendingDeals.size === 0) {
                this.nextDealStartMs = 0;
            }
        }
        this.dealingCards.delete(cardId);
        this.flippingCards.delete(cardId);
        this.facedCards.delete(cardId);
        const mesh = this.cardMeshes.get(cardId);
        if (mesh !== undefined) {
            this.scene.stopAnimation(mesh);
            this.meshFactory.disposeCardMesh(mesh);
            this.cardMeshes.delete(cardId);
        }
    }

    private preparePendingDeal(mesh: Mesh): void {
        mesh.position.copyFrom(this.getDealOrigin());
        mesh.rotationQuaternion = FACE_DOWN_FLAT_QUAT.clone();
        mesh.scaling.copyFrom(Vector3.One());
    }

    private schedulePendingDeal(cardId: string): void {
        const existing = this.pendingDeals.get(cardId);
        if (existing !== undefined) {
            globalThis.clearTimeout(existing);
        }
        const now = Date.now();
        const startAt = Math.max(now, this.nextDealStartMs);
        this.nextDealStartMs = startAt + DEAL_CADENCE_MS;
        const delay = startAt - now;
        const epoch = this.animationEpoch;
        const timeoutId = globalThis.setTimeout(() => {
            this.pendingDeals.delete(cardId);
            if (epoch !== this.animationEpoch) {
                return;
            }
            this.startPendingDeal(cardId);
        }, delay);
        this.pendingDeals.set(cardId, timeoutId);
    }

    private startPendingDeal(cardId: string): void {
        const mesh = this.cardMeshes.get(cardId);
        if (mesh === undefined || mesh.isDisposed()) {
            return;
        }
        const target = this.model.computeTargets(this.expandedNeighborSeat).get(cardId);
        if (target === undefined) {
            return;
        }
        this.dealingCards.add(cardId);
        const epoch = this.animationEpoch;
        const deal = this.animator.animateDeal({
            mesh,
            targetPos: new Vector3(target.x, target.y, target.z),
            targetQuat: this.targetQuaternion(target),
            targetScaling: new Vector3(target.scale, target.scale, target.scale),
            turnsFaceUp: target.faceUp,
            concurrent: Promise.resolve(),
            onComplete: () => {
                if (epoch === this.animationEpoch) {
                    this.dealingCards.delete(cardId);
                }
            },
        });
        void deal.then(() => {
            if (epoch !== this.animationEpoch) {
                return;
            }
            this.dealingCards.delete(cardId);
            this.settleCardAfterDeal(cardId);
        });
    }

    private settleCardAfterDeal(cardId: string): void {
        const mesh = this.cardMeshes.get(cardId);
        if (mesh === undefined) {
            return;
        }
        const target = this.model.computeTargets(this.expandedNeighborSeat).get(cardId);
        if (target === undefined) {
            return;
        }
        const targetPos = new Vector3(target.x, target.y, target.z);
        const targetQuat = this.targetQuaternion(target);
        const targetScale = new Vector3(target.scale, target.scale, target.scale);
        const currentQuat = mesh.rotationQuaternion;
        const rotationDiffers = currentQuat === null || !currentQuat.equalsWithEpsilon(targetQuat, QUATERNION_EPSILON);
        const positionDiffers = !mesh.position.equalsWithEpsilon(targetPos, POSITION_EPSILON);
        const scaleDiffers = !mesh.scaling.equalsWithEpsilon(targetScale, SCALE_EPSILON);
        if (!rotationDiffers && !positionDiffers && !scaleDiffers) {
            return;
        }
        if (!positionDiffers && !scaleDiffers) {
            this.flippingCards.add(cardId);
            void this.animator.animateFlip(mesh, targetQuat).finally(() => this.flippingCards.delete(cardId));
            return;
        }
        this.scene.stopAnimation(mesh);
        void this.animator.animateMeshToTransform(mesh, targetPos, targetQuat, targetScale, LAYOUT_DURATION_MS);
    }

    private relayoutTargets(targets?: Map<string, CardTarget>): void {
        const layout = targets ?? this.model.computeTargets(this.expandedNeighborSeat);
        for (const [cardId, mesh] of this.cardMeshes) {
            if (this.pendingDeals.has(cardId) || this.dealingCards.has(cardId) || this.flippingCards.has(cardId)) {
                continue;
            }
            const target = layout.get(cardId);
            if (target === undefined) {
                continue;
            }
            const targetPos = new Vector3(target.x, target.y, target.z);
            const targetQuat = this.targetQuaternion(target);
            const targetScale = new Vector3(target.scale, target.scale, target.scale);
            const currentQuat = mesh.rotationQuaternion;
            const rotationDiffers =
                currentQuat === null || !currentQuat.equalsWithEpsilon(targetQuat, QUATERNION_EPSILON);
            if (
                !rotationDiffers &&
                mesh.position.equalsWithEpsilon(targetPos, POSITION_EPSILON) &&
                mesh.scaling.equalsWithEpsilon(targetScale, SCALE_EPSILON)
            ) {
                continue;
            }
            this.scene.stopAnimation(mesh);
            void this.animator.animateMeshToTransform(mesh, targetPos, targetQuat, targetScale, LAYOUT_DURATION_MS);
        }
    }

    private snapAllToTargets(): void {
        this.animationEpoch++;
        this.cancelPendingDeals();
        this.dealingCards.clear();
        this.flippingCards.clear();
        this.animator.clear();
        const targets = this.model.computeTargets(this.expandedNeighborSeat);
        for (const [cardId, mesh] of this.cardMeshes) {
            const target = targets.get(cardId);
            if (target !== undefined) {
                this.snapMeshToTarget(mesh, target);
            }
        }
        this.updateSplitTapTargets();
    }

    private cancelPendingDeals(): void {
        for (const timeoutId of this.pendingDeals.values()) {
            globalThis.clearTimeout(timeoutId);
        }
        this.pendingDeals.clear();
        this.nextDealStartMs = 0;
    }

    private snapMeshToTarget(mesh: Mesh, target: CardTarget): void {
        this.scene.stopAnimation(mesh);
        mesh.position.set(target.x, target.y, target.z);
        mesh.rotationQuaternion = this.targetQuaternion(target);
        mesh.scaling.set(target.scale, target.scale, target.scale);
    }

    private targetQuaternion(target: CardTarget): Quaternion {
        const flat = target.faceUp ? FACE_UP_FLAT_QUAT : FACE_DOWN_FLAT_QUAT;
        return Quaternion.RotationAxis(Vector3.UpReadOnly, target.yawRadians).multiply(flat);
    }

    private getDealOrigin(): Vector3 {
        const restingOnDeck =
            deckStackHeight(this.model.shoeCardsRemaining) + Constants.CARD_DEPTH / 2 + DECK_TOP_CLEARANCE;
        return new Vector3(this.deckPositionXZ.x, restingOnDeck, this.deckPositionXZ.z);
    }

    private updateSplitTapTargets(): void {
        const required = new Map<number, Footprint2D>();
        for (const seat of this.model.seats.values()) {
            if (seat.seatIndex === this.model.localSeatIndex) {
                continue;
            }
            const visible = this.model.visibleHands(seat.seatIndex);
            if (visible === null || visible.hands.length <= 1) {
                continue;
            }
            const bounds = computeSplitIndicatorBounds(
                seat.seatIndex,
                this.model.maxSeats,
                visible.hands.map((hand) => hand.cards.length),
                visible.activeIndex,
            );
            if (bounds !== null) {
                required.set(seat.seatIndex, bounds);
            }
        }
        for (const seatIndex of [...this.tapTargets.keys()]) {
            if (!required.has(seatIndex)) {
                this.disposeTapTarget(seatIndex);
            }
        }
        for (const [seatIndex, bounds] of required) {
            this.applyTapBounds(this.getOrCreateTapTarget(seatIndex), bounds);
        }
    }

    private getOrCreateTapTarget(seatIndex: number): Mesh {
        const existing = this.tapTargets.get(seatIndex);
        if (existing !== undefined) {
            return existing;
        }
        const mesh = MeshBuilder.CreateBox(`splitTap_${seatIndex}`, { width: 1, height: 1, depth: 1 }, this.scene);
        mesh.parent = this.root;
        mesh.material = this.getTapMaterial();
        mesh.isPickable = true;
        mesh.isVisible = true;
        this.tapTargets.set(seatIndex, mesh);
        this.tapTargetSeats.set(mesh, seatIndex);
        return mesh;
    }

    private getTapMaterial(): StandardMaterial {
        if (this.tapMaterial === null) {
            const material = new StandardMaterial(TAP_TARGET_MATERIAL_NAME, this.scene);
            material.alpha = 0;
            material.disableDepthWrite = true;
            material.transparencyMode = Material.MATERIAL_ALPHABLEND;
            this.tapMaterial = material;
        }
        return this.tapMaterial;
    }

    private applyTapBounds(mesh: Mesh, bounds: Footprint2D): void {
        const [first, second, third, fourth] = bounds.corners;
        const centerX = (first.x + second.x + third.x + fourth.x) / 4;
        const centerZ = (first.z + second.z + third.z + fourth.z) / 4;
        const width = Math.hypot(second.x - first.x, second.z - first.z);
        const depth = Math.hypot(fourth.x - first.x, fourth.z - first.z);
        const yaw = Math.atan2(-(second.z - first.z), second.x - first.x);
        mesh.position.set(centerX, Constants.CARD_Y_POS + SPLIT_TAP_TARGET_LIFT, centerZ);
        mesh.rotation.y = yaw;
        mesh.scaling.set(width, SPLIT_TAP_TARGET_HEIGHT, depth);
    }

    private disposeTapTarget(seatIndex: number): void {
        const mesh = this.tapTargets.get(seatIndex);
        if (mesh === undefined) {
            return;
        }
        this.tapTargetSeats.delete(mesh);
        mesh.dispose();
        this.tapTargets.delete(seatIndex);
    }

    private isDocumentHidden(): boolean {
        return typeof document !== "undefined" && document.visibilityState === "hidden";
    }
}
