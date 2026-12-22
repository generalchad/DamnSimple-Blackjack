import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Card } from "../../game/Card";
import { BlackjackGame, PlayerHandInfo } from "../../game/BlackjackGame";
import { GameState } from "../../game/GameState";
import { Constants } from "../../Constants";
import { deckStackHeight } from "./DeckStack";
import { HandAnchor } from "./BetLayout";

// Face Up: Rotate the box so its original -Z face (where face texture is applied) points towards world +Y
export const FACE_UP_FLAT_QUAT = Quaternion.RotationAxis(Vector3.RightReadOnly, Math.PI / 2);
// Face Down: Rotate the box so its original +Z face (where back texture is applied) points towards world +Y
export const FACE_DOWN_FLAT_QUAT = Quaternion.RotationAxis(Vector3.RightReadOnly, -Math.PI / 2);
export const QUATERNION_EPSILON = 0.001;

/** Keeps a card waiting on the deck from flickering against the deck's top face. */
const DECK_TOP_CLEARANCE = 0.004;

export interface CardTransform {
    position: Vector3;
    rotationQuaternion: Quaternion;
    scaling: Vector3;
}

/** Target poses for the solo dealer, active player hand, and waiting split hands. */
export class CardLayout {
    private blackjackGame: BlackjackGame;
    private deckPositionXZ: Vector3;

    constructor(blackjackGame: BlackjackGame, deckPositionXZ: Vector3) {
        this.blackjackGame = blackjackGame;
        this.deckPositionXZ = deckPositionXZ.clone();
    }

    /** Where a card being dealt starts: lying on top of the deck as it stands now. */
    public getDealOrigin(): Vector3 {
        const cardsRemaining = this.blackjackGame.getHandManager().getCardsRemainingInDeck();
        const restingOnDeck = deckStackHeight(cardsRemaining) + Constants.CARD_DEPTH / 2 + DECK_TOP_CLEARANCE;
        return new Vector3(this.deckPositionXZ.x, restingOnDeck, this.deckPositionXZ.z);
    }

    /**
     * Calculates the target position, rotation, and scale for a card.
     * @param card The card object.
     * @param indexInHand Index of the card within its specific hand.
     * @param isPlayer True if it's a player's card, false for dealer.
     * @param _handInfo The PlayerHandInfo object (null for dealer).
     * @param handDisplayIndex The display index of the hand (0 for dealer, 0 to N for player).
     * @param handSize Total number of cards in this specific hand.
     * @returns Target position, rotation quaternion, and scaling vector.
     */
    public calculateCardTransform(
        card: Card,
        indexInHand: number,
        isPlayer: boolean,
        _handInfo: PlayerHandInfo,
        handDisplayIndex: number,
        handSize: number,
    ): CardTransform {
        const { position, scaling } = this.calculateCardPlacement(indexInHand, isPlayer, handDisplayIndex, handSize);
        const rotationQuaternion = card.isFaceUp() ? FACE_UP_FLAT_QUAT.clone() : FACE_DOWN_FLAT_QUAT.clone();
        return { position, rotationQuaternion, scaling };
    }

    /** Where a card lies and how large it is drawn, whichever way up it is. */
    public calculateCardPlacement(
        indexInHand: number,
        isPlayer: boolean,
        handDisplayIndex: number,
        handSize: number,
    ): { position: Vector3; scaling: Vector3 } {
        let xPos: number, yPos: number, zPos: number;
        let currentScaling = Vector3.One(); // Default to normal scale
        const activePlayerHandIndex = this.blackjackGame.getActivePlayerHandIndex();
        const gameState = this.blackjackGame.getGameState();

        if (isPlayer) {
            const isThisHandActive = handDisplayIndex === activePlayerHandIndex;
            // Show normally if this hand is active, or if game is over (all hands shown normally),
            // or if it's not player's turn (e.g. dealer's turn, all player hands are effectively "waiting" but shown normally).
            const showNormally =
                isThisHandActive ||
                gameState === GameState.GameOver ||
                (gameState !== GameState.PlayerTurn && gameState !== GameState.Dealing);

            if (showNormally) {
                // Active Player Hand or GameOver or DealerTurn: Position hands normally, potentially spread out
                zPos = Constants.PLAYER_HAND_Z;
                const numPlayerHands = this.blackjackGame.getPlayerHands().length;
                let handGroupCenterX = 0; // Center X for this specific hand's group

                if (numPlayerHands > 1) {
                    // Spread out multiple player hands horizontally
                    const allPlayerHands = this.blackjackGame.getPlayerHands();
                    const groupSpacing = Constants.CARD_WIDTH * 0.4; // Space between hand groups

                    // Calculate visual width for each hand individually, as they can have different card counts
                    const visualWidths = allPlayerHands.map(
                        (h) =>
                            Constants.CARD_WIDTH +
                            Math.max(0, h.cards.length - 1) * Constants.PLAYER_CARD_STACK_X_OFFSET,
                    );
                    // Sum up all visual widths and spacings to get the total group width
                    const totalCombinedWidthOfAllHandGroups =
                        visualWidths.reduce((sum, width) => sum + width, 0) +
                        Math.max(0, (numPlayerHands - 1) * groupSpacing);

                    // Find the starting X position for the center of the first hand
                    let currentHandCenter = -totalCombinedWidthOfAllHandGroups / 2 + visualWidths[0] / 2;

                    // Iterate to find the center of the hand we are currently calculating for
                    for (let i = 1; i <= handDisplayIndex; i++) {
                        // Move from the center of the previous hand to the center of the current hand
                        currentHandCenter += visualWidths[i - 1] / 2 + groupSpacing + visualWidths[i] / 2;
                    }
                    handGroupCenterX = currentHandCenter;
                }
                // If numPlayerHands is 1, handGroupCenterX remains 0, centering the single hand.

                // When dealing the first card of a hand, calculate its position as if it's part of a 2-card hand
                // to prevent it from moving when the second card is dealt. This makes the initial deal smoother.
                const effectiveHandSize = handSize === 1 && indexInHand === 0 ? 2 : handSize;

                // Restored right-to-left stacking logic
                const totalStackWidth = (effectiveHandSize - 1) * Constants.PLAYER_CARD_STACK_X_OFFSET;
                const rightmostCardX = handGroupCenterX + totalStackWidth / 2;
                xPos = rightmostCardX - indexInHand * Constants.PLAYER_CARD_STACK_X_OFFSET;
                yPos = Constants.CARD_Y_POS + indexInHand * Constants.PLAYER_CARD_STACK_Y_OFFSET;
            } else {
                // Waiting (Inactive) Player Hand during PlayerTurn (and Dealing if applicable)
                zPos = Constants.SPLIT_WAITING_HAND_Z;
                currentScaling = new Vector3(
                    Constants.SPLIT_WAITING_HAND_SCALE,
                    Constants.SPLIT_WAITING_HAND_SCALE,
                    Constants.SPLIT_WAITING_HAND_SCALE,
                );

                // Position waiting hands stacked to the bottom right.
                let waitingHandOrder = 0; // Order among the waiting hands (0 for the first waiting hand encountered)
                let nonActiveHandsCounted = 0;
                for (let i = 0; i < this.blackjackGame.getPlayerHands().length; i++) {
                    if (i !== activePlayerHandIndex) {
                        // Count only non-active hands
                        if (i === handDisplayIndex) {
                            waitingHandOrder = nonActiveHandsCounted;
                            break;
                        }
                        nonActiveHandsCounted++;
                    }
                }

                const waitingHandGroupBaseX = Constants.SPLIT_WAITING_HAND_X; // Anchor for the rightmost waiting hand
                const waitingHandGroupBaseY = Constants.SPLIT_WAITING_HAND_Y;
                // Width of a scaled card stack + spacing
                const scaledCardWidth = Constants.CARD_WIDTH * Constants.SPLIT_WAITING_HAND_SCALE;
                const stackXOffsetMini = Constants.PLAYER_CARD_STACK_X_OFFSET * Constants.SPLIT_WAITING_HAND_SCALE;
                const groupOffsetIncrement = scaledCardWidth + Math.max(0, handSize - 1) * stackXOffsetMini + 0.15;

                // When dealing the first card, calculate its position as if it's part of a 2-card hand
                const effectiveHandSize = handSize === 1 && indexInHand === 0 ? 2 : handSize;

                // Restored right-to-left stacking for waiting hands
                const handGroupCenterX = waitingHandGroupBaseX - waitingHandOrder * groupOffsetIncrement;
                const totalMiniStackWidth = (effectiveHandSize - 1) * stackXOffsetMini;
                const rightmostCardX = handGroupCenterX + totalMiniStackWidth / 2;
                xPos = rightmostCardX - indexInHand * stackXOffsetMini;

                // Scale the Y offset based on card depth and scale to prevent z-fighting on scaled cards.
                const stackYOffsetMini = Constants.PLAYER_CARD_STACK_Y_OFFSET * Constants.SPLIT_WAITING_HAND_SCALE;
                yPos = waitingHandGroupBaseY + indexInHand * stackYOffsetMini;
            }
        } else {
            // Dealer cards
            zPos = Constants.DEALER_HAND_Z;
            // When dealing the first card, calculate its position as if it's part of a 2-card hand
            // to prevent it from moving when the second card is dealt.
            const effectiveHandSize = handSize === 1 && indexInHand === 0 ? 2 : handSize;
            const totalWidth = (effectiveHandSize - 1) * Constants.CARD_SPACING;
            const startXDealer = -(totalWidth / 2);
            xPos = startXDealer + indexInHand * Constants.CARD_SPACING;
            yPos = Constants.CARD_Y_POS;
            // Scaling remains Vector3.One()
        }

        return { position: new Vector3(xPos, yPos, zPos), scaling: currentScaling };
    }

    /** Where a player hand's cards lie once they settle. A hand with no cards yet is where its first card will land. */
    public getPlayerHandAnchor(handIndex: number): HandAnchor | null {
        const hand = this.blackjackGame.getPlayerHands()[handIndex];
        if (!hand) {
            return null;
        }
        const handSize = Math.max(hand.cards.length, 1);
        const first = this.calculateCardPlacement(0, true, handIndex, handSize);
        const last = this.calculateCardPlacement(handSize - 1, true, handIndex, handSize);
        const scale = first.scaling.x;
        return {
            x: (first.position.x + last.position.x) / 2,
            y: first.position.y,
            z: first.position.z,
            farEdgeZ: first.position.z - (Constants.CARD_HEIGHT * scale) / 2,
            scale,
        };
    }

    /** Where a lone new hand is dealt: centred on the player's spot at full size. */
    public getSeatAnchor(): HandAnchor {
        return {
            x: 0,
            y: Constants.CARD_Y_POS,
            z: Constants.PLAYER_HAND_Z,
            farEdgeZ: Constants.PLAYER_HAND_Z - Constants.CARD_HEIGHT / 2,
            scale: 1,
        };
    }
}
