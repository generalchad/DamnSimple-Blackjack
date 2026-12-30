import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Card } from "../../game/Card";
import { BlackjackGame, PlayerHandInfo } from "../../game/BlackjackGame";
import { GameState, GameResult } from "../../game/GameState";
import { Constants, QualityLevel } from "../../Constants";
import { HandEvaluator } from "../../game/rules/HandEvaluator";
import { Logger } from "../../utils/Logger";
import { HandAnchor, HandAnchorSource } from "./BetLayout";
import { CardTextureCache } from "./CardTextureCache";
import { CardMeshFactory } from "./CardMeshFactory";
import { CardLayout, FACE_UP_FLAT_QUAT, FACE_DOWN_FLAT_QUAT, QUATERNION_EPSILON } from "./CardLayout";
import { CardAnimator } from "./CardAnimator";
import { MOVING_CARD_DRAW_ORDER, cardDrawOrder, cardOverlayDrawOrder } from "./CardDrawOrder";

export class CardVisualizer implements HandAnchorSource {
    private scene: Scene;
    private blackjackGame: BlackjackGame;
    private cardMeshes: Map<string, Mesh> = new Map(); // Card UniqueID -> Mesh
    private textureCache: CardTextureCache;
    private meshFactory: CardMeshFactory;
    private layout: CardLayout;
    private animator: CardAnimator;

    constructor(root: TransformNode, blackjackGame: BlackjackGame, deckPositionXZ: Vector3) {
        const scene = root.getScene();
        this.scene = scene;
        this.blackjackGame = blackjackGame;
        this.textureCache = new CardTextureCache(scene);
        this.meshFactory = new CardMeshFactory(root, this.textureCache);
        this.layout = new CardLayout(blackjackGame, deckPositionXZ);
        this.animator = new CardAnimator(scene);

        this.blackjackGame.addCardFlipCallback(
            "cardVisualizerFlipHandler",
            (card) => this.updateCardVisual(card, false), // This will find the card in its hand
        );
        // Each hand draws after the last, but a player's own hand over the cards must still hide them.
        for (let group = 1; group <= Constants.MAX_SPLIT_HANDS; group++) {
            root.getScene().setRenderingAutoClearDepthStencil(group, false);
        }
        this.getCardBackMaterial(); // Pre-cache back
        this.getCardSideMaterial(); // Pre-cache side
        this.meshFactory.getDimmedMaterial(); // Pre-cache dimmed material
        this.meshFactory.getBustedMaterial(); // Pre-cache busted material

        Logger.debug("[CardViz] Initialized (Using CardMeister SVGs).");
    }

    /** Changes the size of card faces, including those on the table. Cards on the move carry on. */
    public setQualityLevel(level: QualityLevel): void {
        this.textureCache.setQualityLevel(level);
        const playerCards = this.blackjackGame.getPlayerHands().flatMap((hand) => hand.cards);
        for (const card of [...playerCards, ...this.blackjackGame.getDealerHand()]) {
            const mesh = this.cardMeshes.get(card.getUniqueId());
            if (mesh !== undefined) {
                void this.meshFactory.applyCardFace(card, mesh).catch((error: unknown) => {
                    Logger.error(`[CardViz] Could not redraw ${card.getCid()} at ${level} quality:`, error);
                });
            }
        }
    }

    public getCardBackMaterial(): StandardMaterial {
        return this.meshFactory.getCardBackMaterial();
    }

    public getCardSideMaterial(): StandardMaterial {
        return this.meshFactory.getCardSideMaterial();
    }

    /** Where a card being dealt starts: lying on top of the deck as it stands now. */
    private getDealOrigin(): Vector3 {
        return this.layout.getDealOrigin();
    }

    public getCardWidth(): number {
        return Constants.CARD_WIDTH;
    }
    public getCardHeight(): number {
        return Constants.CARD_HEIGHT;
    }
    public getCardDepth(): number {
        return Constants.CARD_DEPTH;
    }
    public getCardCornerRadius(): number {
        return Constants.CARD_CORNER_RADIUS;
    }

    /**
     * Gets the mesh associated with a card's unique ID.
     * @param cardId The unique ID of the card.
     * @returns The card's mesh, or undefined if not found.
     */
    public getCardMesh(cardId: string): Mesh | undefined {
        return this.cardMeshes.get(cardId);
    }

    /** Toggles the `disableDepthWrite` property on all primary card materials. */
    public toggleDepthWriteOnMaterials(): void {
        const allMaterials = [...this.meshFactory.getSharedMaterials(), ...this.textureCache.getFaceMaterials()];
        let isDisabling = false;
        // Check the state of the first material to decide whether to enable or disable for all
        if (allMaterials[0]) {
            isDisabling = !allMaterials[0].disableDepthWrite;
        }

        allMaterials.forEach((mat) => {
            if (mat) {
                mat.disableDepthWrite = isDisabling;
            }
        });
        Logger.debug(`[CardViz] Set disableDepthWrite to ${isDisabling} for all card materials.`);
    }

    /** Creates the card mesh and initiates material loading and animation.
     * @param handDisplayIndex For player, this is the index in playerHands array. For dealer, it's typically 0.
     */
    public async createCardMesh(
        card: Card,
        indexInHand: number,
        isPlayer: boolean,
        handDisplayIndex: number,
        faceUp: boolean,
    ): Promise<void> {
        const cardId = card.getUniqueId();
        let cardMesh = this.cardMeshes.get(cardId);

        const isHoleCardCandidateOnCreate = !isPlayer && indexInHand === 0;
        if (isHoleCardCandidateOnCreate) {
            Logger.debug(
                `%c[CardViz HOLE_DEBUG] createCardMesh for HOLE CARD ${card.toString()} (ID: ${cardId}). Mesh exists: ${!!cardMesh}. Target FaceUp: ${faceUp}`,
                "color: red;",
            );
        }

        if (cardMesh) {
            // If reusing for a new deal animation, ensure it starts from the deck.
            cardMesh.position = this.getDealOrigin();
            cardMesh.rotationQuaternion = FACE_DOWN_FLAT_QUAT.clone();
        } else {
            cardMesh = this.meshFactory.createCardMesh(card);
            cardMesh.position = this.getDealOrigin();
            cardMesh.rotationQuaternion = FACE_DOWN_FLAT_QUAT.clone();
            this.cardMeshes.set(cardId, cardMesh);

            try {
                await this.meshFactory.applyCardFace(card, cardMesh);
            } catch (err) {
                Logger.error(`[CardViz] Error getting face material for ${card.getCid()} in createCardMesh:`, err);
                const errorMaterial = this.meshFactory.getOrCreateErrorMaterial(
                    `errorMat_face_runtime_${card.getCid()}`,
                    new Color3(1, 0, 1),
                    new Color3(0.5, 0, 0.5),
                );
                this.meshFactory.setCardFaceMaterial(cardMesh, errorMaterial);
            }
        }

        await this.animateCardDealing(cardMesh!, indexInHand, isPlayer, handDisplayIndex, faceUp, card);
    }

    /** Creates a card mesh instantly at its final position/rotation. Used for restoring state. */
    private async createCardMeshInstant(
        card: Card,
        indexInHand: number,
        isPlayer: boolean,
        handInfo: PlayerHandInfo,
        handDisplayIndex: number,
    ): Promise<void> {
        const cardId = card.getUniqueId();
        const cardMesh = this.meshFactory.createCardMesh(card, `multiMat_${cardId}_instant`);

        cardMesh.renderingGroupId = isPlayer ? handDisplayIndex + 1 : 0;
        cardMesh.alphaIndex = cardDrawOrder(indexInHand);

        const { position, rotationQuaternion, scaling } = this.layout.calculateCardTransform(
            card,
            indexInHand,
            isPlayer,
            handInfo,
            handDisplayIndex,
            handInfo.cards.length,
        );
        cardMesh.position = position;
        cardMesh.rotationQuaternion = rotationQuaternion.clone();
        cardMesh.scaling = scaling;

        this.cardMeshes.set(cardId, cardMesh);
        if (isPlayer) this.applyVisualTreatment(cardMesh, handInfo, handDisplayIndex);

        try {
            await this.meshFactory.applyCardFace(card, cardMesh);
        } catch (err) {
            Logger.error(`[CardViz] Error setting face material for instant card ${card.getCid()}:`, err);
            const errorMaterial = this.meshFactory.getOrCreateErrorMaterial(
                `errorMat_face_instant_${card.getCid()}`,
                new Color3(0, 0.5, 1),
                new Color3(0, 0.2, 0.5),
            );
            this.meshFactory.setCardFaceMaterial(cardMesh, errorMaterial);
        }
    }

    public renderCards(isRestoring: boolean = false): Promise<void> {
        const playerHands = this.blackjackGame.getPlayerHands();
        const dealerHandFromGame = this.blackjackGame.getDealerHand();
        const allVisibleCardIds = new Set<string>();
        const creationPromises: Promise<void>[] = [];
        const animationPromises: Promise<void>[] = [];
        const currentGameState = this.blackjackGame.getGameState();

        // Render Player Hands
        playerHands.forEach((handInfo, handDisplayIndex) => {
            handInfo.cards.forEach((card, indexInHand) => {
                const cardId = card.getUniqueId();
                allVisibleCardIds.add(cardId);
                const cardMesh = this.cardMeshes.get(cardId);

                if (!cardMesh) {
                    if (isRestoring) {
                        creationPromises.push(
                            this.createCardMeshInstant(card, indexInHand, true, handInfo, handDisplayIndex),
                        );
                    } else if (currentGameState !== GameState.Dealing) {
                        // Only create instantly if NOT in Dealing state and not restoring.
                        // During Dealing, createCardMesh (via notifyCardDealt) is responsible.
                        Logger.warn(
                            `[CardViz] renderCards: Mesh for player card ${card.toString()} (Hand ${handDisplayIndex}) not found. State: ${GameState[currentGameState]}. Creating instant as fallback.`,
                        );
                        creationPromises.push(
                            this.createCardMeshInstant(card, indexInHand, true, handInfo, handDisplayIndex),
                        );
                    } else {
                        // In Dealing state and mesh not found: do nothing here.
                        // The animated createCardMesh path is expected to handle it.
                    }
                } else {
                    cardMesh.renderingGroupId = handDisplayIndex + 1;

                    const { position, rotationQuaternion, scaling } = this.layout.calculateCardTransform(
                        card,
                        indexInHand,
                        true,
                        handInfo,
                        handDisplayIndex,
                        handInfo.cards.length,
                    );

                    let needsChange =
                        !cardMesh.position.equalsWithEpsilon(position, 0.01) ||
                        !(
                            cardMesh.rotationQuaternion &&
                            cardMesh.rotationQuaternion.equalsWithEpsilon(rotationQuaternion, QUATERNION_EPSILON)
                        ) ||
                        !cardMesh.scaling.equalsWithEpsilon(scaling, 0.01);
                    if (!cardMesh.rotationQuaternion && rotationQuaternion) needsChange = true;

                    if (!isRestoring && needsChange) {
                        animationPromises.push(
                            this.animator.animateMeshToTransform(
                                cardMesh,
                                position,
                                rotationQuaternion,
                                scaling,
                                Constants.SPLIT_CARD_ANIM_DURATION_MS,
                                false,
                            ),
                        );
                    } else if (needsChange) {
                        cardMesh.position = position;
                        if (!cardMesh.rotationQuaternion) cardMesh.rotationQuaternion = Quaternion.Identity();
                        cardMesh.rotationQuaternion.copyFrom(rotationQuaternion);
                        cardMesh.scaling = scaling;
                    }
                    this.applyVisualTreatment(cardMesh, handInfo, handDisplayIndex);
                }
            });
        });

        // Render Dealer Hand
        dealerHandFromGame.forEach((card, indexInHand) => {
            const cardId = card.getUniqueId();
            allVisibleCardIds.add(cardId);
            const cardMesh = this.cardMeshes.get(cardId);
            const dummyDealerHandInfo: PlayerHandInfo = {
                id: "dealer",
                cards: dealerHandFromGame,
                bet: 0,
                result: GameResult.InProgress,
                isResolved: false,
                canHit: true,
                isBlackjack: false,
                isSplitAces: false,
            };

            if (indexInHand === 0) {
                // This is the hole card candidate
                Logger.debug(
                    `%c[CardViz HOLE_DEBUG] renderCards: Processing dealer card 0 (HOLE): ${card.toString()} (ID: ${cardId}). Mesh found: ${!!cardMesh}. FaceUp: ${card.isFaceUp()}`,
                    "color: red;",
                );
            }

            if (!cardMesh) {
                if (isRestoring) {
                    creationPromises.push(this.createCardMeshInstant(card, indexInHand, false, dummyDealerHandInfo, 0));
                } else if (currentGameState !== GameState.Dealing) {
                    // Only create instantly if NOT in Dealing state and not restoring.
                    // During Dealing, createCardMesh (via notifyCardDealt) is responsible.
                    Logger.warn(
                        `[CardViz] renderCards: Mesh for dealer card ${card.toString()} not found. State: ${GameState[currentGameState]}. Creating instant as fallback.`,
                    );
                    creationPromises.push(this.createCardMeshInstant(card, indexInHand, false, dummyDealerHandInfo, 0));
                } else {
                    // In Dealing state and mesh not found: do nothing here.
                    // The animated createCardMesh path is expected to handle it for the hole card or any other dealer card during initial deal.
                    if (indexInHand === 0 && !card.isFaceUp()) {
                        // Specifically for the hole card during dealing
                        Logger.debug(
                            `%c[CardViz HOLE_DEBUG] renderCards: HOLE CARD ${card.toString()} mesh not found during Dealing state. Expecting animated path.`,
                            "color: red;",
                        );
                    }
                }
            } else {
                cardMesh.renderingGroupId = 0;

                const { position, rotationQuaternion, scaling } = this.layout.calculateCardTransform(
                    card,
                    indexInHand,
                    false,
                    dummyDealerHandInfo,
                    0,
                    dealerHandFromGame.length,
                );
                let needsChange =
                    !cardMesh.position.equalsWithEpsilon(position, 0.01) ||
                    !(
                        cardMesh.rotationQuaternion &&
                        cardMesh.rotationQuaternion.equalsWithEpsilon(rotationQuaternion, QUATERNION_EPSILON)
                    ) ||
                    !cardMesh.scaling.equalsWithEpsilon(scaling, 0.01);
                if (!cardMesh.rotationQuaternion && rotationQuaternion) needsChange = true;

                if (needsChange) {
                    // Dealer cards usually update instantly from renderCards unless it's a flip
                    cardMesh.position = position;
                    if (!cardMesh.rotationQuaternion) cardMesh.rotationQuaternion = Quaternion.Identity();
                    cardMesh.rotationQuaternion.copyFrom(rotationQuaternion);
                    cardMesh.scaling = scaling;
                }
                cardMesh.alphaIndex = cardDrawOrder(indexInHand);
                this.removeVisualTreatmentOverlay(cardMesh);
            }
        });

        return Promise.all([...creationPromises, ...animationPromises])
            .then(() => {
                // If the game is currently in the Dealing state and not restoring, skip cleanup.
                // Meshes are actively being created and animated in.
                // A renderCards call during Dealing (e.g., from an onHandModified event)
                // should not prematurely clean up meshes that are part of the ongoing deal sequence.
                if (currentGameState === GameState.Dealing && !isRestoring) {
                    return;
                }

                this.cardMeshes.forEach((mesh, id) => {
                    if (!allVisibleCardIds.has(id)) {
                        const isDisposingHoleCard =
                            dealerHandFromGame.length > 0 && dealerHandFromGame[0].getUniqueId() === id;
                        if (isDisposingHoleCard) {
                            Logger.error(
                                `%c[CardViz HOLE_DEBUG] renderCards: DISPOSING MESH FOR HOLE CARD! ID: ${id}`,
                                "color: red; font-weight: bold; text-decoration: underline;",
                            );
                        }
                        this.disposeCardMesh(id);
                    }
                });
            })
            .catch((error) => {
                Logger.error("[CardViz] Error during async mesh creation/animation in renderCards:", error);
            });
    }

    private disposeCardMesh(cardId: string): void {
        const mesh = this.cardMeshes.get(cardId);
        if (mesh) {
            this.meshFactory.disposeCardMesh(mesh);
            this.cardMeshes.delete(cardId);
        }
    }

    private async repositionHandCards(isPlayer: boolean, handDisplayIndex: number, newHandSize: number): Promise<void> {
        const handCards = isPlayer
            ? this.blackjackGame.getPlayerHands()[handDisplayIndex].cards
            : this.blackjackGame.getDealerHand();
        const handInfo = isPlayer ? this.blackjackGame.getPlayerHands()[handDisplayIndex] : null; // null for dealer for simplicity
        const repositionPromises: Promise<void>[] = [];

        handCards.forEach((card, indexInHand) => {
            const cardMesh = this.cardMeshes.get(card.getUniqueId());
            // Only reposition existing cards, not the new one being dealt (which is at index hand.length - 1, or newHandSize - 1)
            if (cardMesh && indexInHand < newHandSize - 1) {
                // -1 because new card is not yet in this loop
                const {
                    position: newPosition,
                    rotationQuaternion: newRotation,
                    scaling: newScaling,
                } = this.layout.calculateCardTransform(
                    card,
                    indexInHand,
                    isPlayer,
                    handInfo!,
                    handDisplayIndex,
                    newHandSize,
                );

                repositionPromises.push(
                    this.animator.animateMeshToTransform(
                        cardMesh,
                        newPosition,
                        newRotation,
                        newScaling,
                        Constants.REPOSITION_DURATION_MS,
                        false,
                    ),
                );

                // Also update the visual treatment (which sets the draw order) immediately.
                if (isPlayer && handInfo) {
                    this.applyVisualTreatment(cardMesh, handInfo, handDisplayIndex);
                }
            }
        });

        await Promise.all(repositionPromises);
    }

    /** Where a player hand's cards lie once they settle. A hand with no cards yet is where its first card will land. */
    public getPlayerHandAnchor(handIndex: number): HandAnchor | null {
        return this.layout.getPlayerHandAnchor(handIndex);
    }

    /** Where a lone new hand is dealt: centred on the player's spot at full size. */
    public getSeatAnchor(): HandAnchor {
        return this.layout.getSeatAnchor();
    }

    /** Applies dimming or busted tint to player hand cards if they are not active or are busted. */
    private applyVisualTreatment(mesh: Mesh, handInfo: PlayerHandInfo, handDisplayIndex: number): void {
        const isActiveHand = handDisplayIndex === this.blackjackGame.getActivePlayerHandIndex();
        const isBusted =
            handInfo.result === GameResult.DealerWins && HandEvaluator.calculateScore(handInfo.cards).score > 21;

        // Dealer is group 0. Player hands start at 1.
        mesh.renderingGroupId = handDisplayIndex + 1;

        this.removeVisualTreatmentOverlay(mesh);

        // The card's place in the hand decides what it is drawn over.
        const cardId = mesh.name.replace("card_", "");
        const indexInHand = handInfo.cards.findIndex((c) => c.getUniqueId() === cardId);

        if (indexInHand !== -1) {
            mesh.alphaIndex = cardDrawOrder(indexInHand);

            let overlayMaterial: StandardMaterial | null = null;

            // Apply treatment if the game is in PlayerTurn state and there are multiple hands
            if (
                this.blackjackGame.getGameState() === GameState.PlayerTurn &&
                this.blackjackGame.getPlayerHands().length > 1
            ) {
                if (!isActiveHand) {
                    // If the hand is not the active one
                    if (isBusted && handInfo.isResolved) {
                        // And it's busted and resolved (player can't act on it)
                        overlayMaterial = this.meshFactory.getBustedMaterial();
                    } else {
                        // Not active, not busted (just waiting) or busted but not yet resolved from player perspective
                        overlayMaterial = this.meshFactory.getDimmedMaterial();
                    }
                }
                // Active hand gets no overlay from here during PlayerTurn.
            } else if (isBusted && handInfo.isResolved && this.blackjackGame.getGameState() !== GameState.GameOver) {
                // If a hand busts (even if it's the only one), and is resolved, show busted overlay until game over
                overlayMaterial = this.meshFactory.getBustedMaterial();
            }

            if (overlayMaterial) {
                let overlayMesh = mesh.getChildMeshes(true, (node) => node.name === `${mesh.name}_overlay`)[0] as Mesh;
                if (!overlayMesh) {
                    overlayMesh = MeshBuilder.CreatePlane(
                        `${mesh.name}_overlay`,
                        {
                            width: Constants.CARD_WIDTH,
                            height: Constants.CARD_HEIGHT,
                        },
                        this.scene,
                    );
                    overlayMesh.setParent(mesh);
                    overlayMesh.isPickable = false;
                }
                overlayMesh.renderingGroupId = mesh.renderingGroupId;
                overlayMesh.alphaIndex = cardOverlayDrawOrder(indexInHand);
                overlayMesh.material = overlayMaterial;
                overlayMesh.position = new Vector3(0, 0, -0.002); // Slightly in front of card face in local space
                overlayMesh.rotationQuaternion = Quaternion.Identity();
                overlayMesh.isVisible = true;
            }
        }
    }

    private removeVisualTreatmentOverlay(mesh: Mesh): void {
        const overlayMesh = mesh.getChildMeshes(true, (node) => node.name === `${mesh.name}_overlay`)[0] as Mesh;
        if (overlayMesh) {
            overlayMesh.isVisible = false;
        }
    }

    public updateCardVisual(card: Card, forceImmediate: boolean = false): Promise<void> {
        const cardId = card.getUniqueId();
        const cardMesh = this.cardMeshes.get(cardId);

        const isHoleCardCandidate =
            this.blackjackGame.getDealerHand().length > 0 &&
            this.blackjackGame.getDealerHand()[0].getUniqueId() === cardId;
        if (isHoleCardCandidate) {
            Logger.debug(
                `%c[CardViz HOLE_DEBUG] updateCardVisual for HOLE CARD ${card.toString()} (ID: ${cardId}). Mesh found: ${!!cardMesh}. Logical faceUp=${card.isFaceUp()}`,
                "color: red; font-weight: bold;",
            );
        }

        if (!cardMesh) {
            if (isHoleCardCandidate) {
                Logger.error(
                    `%c[CardViz HOLE_DEBUG] HOLE CARD ${card.toString()} MESH NOT FOUND in updateCardVisual!`,
                    "color: red; font-weight: bold;",
                );
            }
            return Promise.resolve();
        }

        let ownerHandInfo: PlayerHandInfo | null = null;
        let ownerHandDisplayIndex: number = -1;
        let indexInOwnerHand: number = -1;
        let isPlayerCard = false;
        let handSize = 0;

        for (let i = 0; i < this.blackjackGame.getPlayerHands().length; i++) {
            const hand = this.blackjackGame.getPlayerHands()[i];
            const cardIdx = hand.cards.findIndex((c) => c.getUniqueId() === cardId);
            if (cardIdx !== -1) {
                ownerHandInfo = hand;
                ownerHandDisplayIndex = i;
                indexInOwnerHand = cardIdx;
                isPlayerCard = true;
                handSize = hand.cards.length;
                break;
            }
        }
        if (!isPlayerCard) {
            const dealerCards = this.blackjackGame.getDealerHand();
            const cardIdx = dealerCards.findIndex((c) => c.getUniqueId() === cardId);
            if (cardIdx !== -1) {
                ownerHandInfo = {
                    id: "dealer",
                    cards: dealerCards,
                    bet: 0,
                    result: GameResult.InProgress,
                    isResolved: false,
                    canHit: true,
                    isBlackjack: false,
                    isSplitAces: false,
                }; // Dummy for dealer
                ownerHandDisplayIndex = 0;
                indexInOwnerHand = cardIdx;
                handSize = dealerCards.length;
            } else {
                return Promise.resolve();
            }
        }

        if (!ownerHandInfo) return Promise.resolve();

        const { rotationQuaternion: targetQuat } = this.layout.calculateCardTransform(
            card,
            indexInOwnerHand,
            isPlayerCard,
            ownerHandInfo,
            ownerHandDisplayIndex,
            handSize,
        );

        if (!cardMesh.rotationQuaternion) {
            cardMesh.rotationQuaternion = Quaternion.FromEulerVector(cardMesh.rotation);
        }

        const currentQuaternion = cardMesh.rotationQuaternion;
        const needsRotation = !currentQuaternion.equalsWithEpsilon(targetQuat, QUATERNION_EPSILON);
        let flipPromise: Promise<void> = Promise.resolve();

        if (needsRotation && !forceImmediate) {
            flipPromise = this.animator.animateFlip(cardMesh, targetQuat.clone());
        } else if (needsRotation && forceImmediate) {
            cardMesh.rotationQuaternion = targetQuat.clone();
        } else {
            if (currentQuaternion && !currentQuaternion.equals(targetQuat)) {
                // Ensure exact match if no animation
                cardMesh.rotationQuaternion = targetQuat.clone();
            }
        }
        if (isPlayerCard) {
            this.applyVisualTreatment(cardMesh, ownerHandInfo, ownerHandDisplayIndex);
        }
        return flipPromise;
    }

    /** Removes every card. Materials and textures stay loaded for the next round. */
    public clearTable(): void {
        this.animator.clear();
        this.cardMeshes.forEach((mesh, cardId) => {
            this.disposeCardMesh(cardId);
        });
        this.cardMeshes.clear();
        Logger.debug("[CardViz] Cleared table visuals.");
    }

    /** Removes every card with the materials, textures, and off-screen container behind them. */
    public dispose(): void {
        this.clearTable();
        this.textureCache.dispose();
        this.meshFactory.disposeSharedMaterials();
    }

    public isAnimationInProgress(): boolean {
        return this.animator.isAnimationInProgress(this.cardMeshes.values());
    }

    private animateCardDealing(
        mesh: Mesh,
        indexInHand: number,
        isPlayer: boolean,
        handDisplayIndex: number,
        _faceUp: boolean,
        card: Card,
    ): Promise<void> {
        const handInfo = isPlayer
            ? this.blackjackGame.getPlayerHands()[handDisplayIndex]
            : {
                  id: "dealer",
                  cards: this.blackjackGame.getDealerHand(),
                  bet: 0,
                  result: GameResult.InProgress,
                  isResolved: false,
                  canHit: true,
                  isBlackjack: false,
                  isSplitAces: false,
              };
        const finalHandSize = handInfo.cards.length;

        const {
            position: targetPos,
            rotationQuaternion: targetQuat,
            scaling: targetScaling,
        } = this.layout.calculateCardTransform(card, indexInHand, isPlayer, handInfo, handDisplayIndex, finalHandSize);

        mesh.renderingGroupId = isPlayer ? handDisplayIndex + 1 : 0;
        mesh.alphaIndex = MOVING_CARD_DRAW_ORDER;

        const turnsFaceUp = card.isFaceUp();
        const repositionPromise = this.repositionHandCards(isPlayer, handDisplayIndex, finalHandSize);

        return this.animator.animateDeal({
            mesh,
            targetPos,
            targetQuat,
            targetScaling,
            turnsFaceUp,
            concurrent: repositionPromise,
            onComplete: () => {
                if (isPlayer) {
                    this.applyVisualTreatment(mesh, handInfo, handDisplayIndex);
                } else {
                    mesh.alphaIndex = cardDrawOrder(indexInHand);
                }

                const logicalCardData = isPlayer
                    ? this.blackjackGame.getPlayerHands()[handDisplayIndex]?.cards[indexInHand]
                    : this.blackjackGame.getDealerHand()[indexInHand];

                if (logicalCardData && mesh.rotationQuaternion) {
                    const expectedQuatAfterAnim = logicalCardData.isFaceUp()
                        ? FACE_UP_FLAT_QUAT.clone()
                        : FACE_DOWN_FLAT_QUAT.clone();
                    if (!mesh.rotationQuaternion.equalsWithEpsilon(expectedQuatAfterAnim, QUATERNION_EPSILON)) {
                        mesh.rotationQuaternion = expectedQuatAfterAnim.clone();
                    }
                }
            },
        });
    }
}
