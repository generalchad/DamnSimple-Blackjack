// src/debug/MultiSeatPreview.ts
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { Card, Rank, Suit } from "../game/Card";
import { GameResult } from "../game/GameState";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { DEFAULT_RULES_CONFIG } from "../game/rules/RulesConfig";
import {
    PROTOCOL_VERSION,
    PublicCardDto,
    PublicDealerView,
    PublicHandView,
    PublicSeatView,
    PublicTableSnapshot,
    TableEvent,
} from "../multiplayer/Protocol";
import { CENTRE_SEAT_SLOT } from "../scenes/components/SeatArcLayout";
import { createGuiRoot } from "../ui/GuiRoot";
import { SeatHudUI } from "../ui/SeatHudUI";
import { buildSeatBadge } from "../online/OnlineTableSession";
import { Theme } from "../ui/Theme";
import {
    applyButtonVariant,
    createEqualRow,
    createLabel,
    createRow,
    createSpacer,
    createThemedButton,
    createThemedPanel,
} from "../ui/factories/ThemedControls";
import { Logger } from "../utils/Logger";

const PREVIEW_CARD_ID_PREFIX = "preview";
const PREVIEW_TABLE_ID = "preview-table";
const PREVIEW_ROUND_ID = "preview-round-1";
const PREVIEW_DEALER_HOLE_ID = "preview-hole";
const PREVIEW_DEALER_UP_ID = "preview-dealer-up";
const PREVIEW_BET_CHIPS = 20;
const PREVIEW_SHOE_CARDS_REMAINING = 240;
const PREVIEW_SERVER_NOW_MS = 1_000_000;
const PREVIEW_TURN_DEADLINE_MS = 15_000;

const PREVIEW_PANEL_WIDTH = 380;
const PREVIEW_ROW_BUTTON_HEIGHT = "46px";
const TOOLBAR_GAP = 8;

export interface MultiSeatPreviewData {
    snapshot: PublicTableSnapshot;
    dealEvents: TableEvent[];
    localSeatIndex: number;
}

export interface MultiSeatPreviewCallbacks {
    onSelectSeats: (seatCount: 6 | 7) => void;
    onReplayDeal: () => void;
    onClose: () => void;
}

interface PlannedCard {
    id: string;
    suit: Suit;
    rank: Rank;
}

interface PlannedHand {
    handId: string;
    cards: readonly PlannedCard[];
    isSplitHand: boolean;
}

interface PlannedSeat {
    seatIndex: number;
    hands: readonly PlannedHand[];
}

function hiddenCard(id: string): PublicCardDto {
    return { kind: "hidden", id };
}

function faceUpCard(id: string, suit: Suit, rank: Rank): PublicCardDto {
    return { kind: "faceUp", id, suit, rank };
}

function plannedHand(
    seatIndex: number,
    handIndex: number,
    isSplitHand: boolean,
    cards: readonly (readonly [Suit, Rank])[],
): PlannedHand {
    const handId = `${PREVIEW_CARD_ID_PREFIX}-s${seatIndex}-h${handIndex}`;
    return {
        handId,
        isSplitHand,
        cards: cards.map(([suit, rank], cardIndex) => ({
            id: `${handId}-c${cardIndex}`,
            suit,
            rank,
        })),
    };
}

function planSeats(seatCount: 6 | 7): PlannedSeat[] {
    return [
        {
            seatIndex: 0,
            hands: [
                plannedHand(0, 0, false, [
                    [Suit.Diamonds, Rank.Two],
                    [Suit.Clubs, Rank.Five],
                    [Suit.Hearts, Rank.Nine],
                ]),
            ],
        },
        {
            seatIndex: 1,
            hands: [
                plannedHand(1, 0, true, [
                    [Suit.Hearts, Rank.Eight],
                    [Suit.Spades, Rank.Five],
                ]),
                plannedHand(1, 1, true, [
                    [Suit.Clubs, Rank.Eight],
                    [Suit.Diamonds, Rank.King],
                ]),
            ],
        },
        {
            seatIndex: 2,
            hands: [
                plannedHand(2, 0, false, [
                    [Suit.Spades, Rank.King],
                    [Suit.Diamonds, Rank.Six],
                ]),
            ],
        },
        {
            seatIndex: 3,
            hands: [
                plannedHand(3, 0, true, [
                    [Suit.Hearts, Rank.Ten],
                    [Suit.Clubs, Rank.Seven],
                ]),
                plannedHand(3, 1, true, [
                    [Suit.Spades, Rank.Nine],
                    [Suit.Diamonds, Rank.Eight],
                ]),
                plannedHand(3, 2, true, [
                    [Suit.Clubs, Rank.Ace],
                    [Suit.Hearts, Rank.Six],
                ]),
            ],
        },
        {
            seatIndex: 4,
            hands: [
                plannedHand(4, 0, false, [
                    [Suit.Hearts, Rank.Queen],
                    [Suit.Clubs, Rank.Four],
                    [Suit.Spades, Rank.Two],
                ]),
            ],
        },
        {
            seatIndex: 5,
            hands: [
                plannedHand(5, 0, false, [
                    [Suit.Diamonds, Rank.Jack],
                    [Suit.Spades, Rank.Nine],
                ]),
            ],
        },
        {
            seatIndex: 6,
            hands: [
                plannedHand(6, 0, false, [
                    [Suit.Hearts, Rank.Seven],
                    [Suit.Spades, Rank.Seven],
                ]),
            ],
        },
    ].slice(0, seatCount);
}

function buildHandView(hand: PlannedHand): PublicHandView {
    const cards = hand.cards.map((card) => faceUpCard(card.id, card.suit, card.rank));
    const score = HandEvaluator.calculateScore(hand.cards.map((card) => new Card(card.suit, card.rank)));
    return {
        handId: hand.handId,
        cards,
        betChips: PREVIEW_BET_CHIPS,
        score: score.score,
        isSoft: score.isSoft,
        result: GameResult.InProgress,
        isResolved: false,
        isBlackjack: false,
        isSplitAces: false,
        isSplitHand: hand.isSplitHand,
        payoutCents: null,
    };
}

function buildSeatView(plan: PlannedSeat, localSeatIndex: number): PublicSeatView {
    const hands = plan.hands.map(buildHandView);
    return {
        seatIndex: plan.seatIndex,
        seatId: `${PREVIEW_CARD_ID_PREFIX}-seat-${plan.seatIndex}`,
        label: `Seat ${plan.seatIndex + 1}`,
        status: "occupied",
        isSittingOut: false,
        hasBetThisRound: true,
        passedThisRound: false,
        betChips: hands.reduce((sum, hand) => sum + hand.betChips, 0),
        insuranceCents: 0,
        insuranceDecision: "ineligible",
        insurancePayoutCents: null,
        hands,
        activeHandId: plan.seatIndex === localSeatIndex ? (hands[0]?.handId ?? null) : null,
    };
}

function buildDealerView(cards: readonly PublicCardDto[]): PublicDealerView {
    const visibleCards = cards
        .filter((card): card is Extract<PublicCardDto, { kind: "faceUp" }> => card.kind === "faceUp")
        .map((card) => new Card(card.suit, card.rank));
    const score = visibleCards.length > 0 ? HandEvaluator.calculateScore(visibleCards) : { score: 0, isSoft: false };
    return {
        cards: [...cards],
        visibleScore: score.score,
        visibleIsSoft: score.isSoft,
        holeCardRevealed: false,
    };
}

function buildDealEvents(
    seatPlans: readonly PlannedSeat[],
    dealerCards: readonly [PublicCardDto, PublicCardDto],
): TableEvent[] {
    const events: TableEvent[] = [];
    let seq = 2;

    const pushDealt = (seatIndex: number | null, handId: string | null, card: PublicCardDto): void => {
        events.push({
            seq,
            tableId: PREVIEW_TABLE_ID,
            serverNowMs: PREVIEW_SERVER_NOW_MS + seq,
            type: "card_dealt",
            seatIndex,
            handId,
            card,
        });
        seq++;
    };

    const dealtCard = (card: PlannedCard): PublicCardDto => faceUpCard(card.id, card.suit, card.rank);

    pushDealt(null, null, dealerCards[0]);
    for (const seat of seatPlans) {
        const firstHand = seat.hands[0];
        const firstCard = firstHand?.cards[0];
        if (firstHand !== undefined && firstCard !== undefined) {
            pushDealt(seat.seatIndex, firstHand.handId, dealtCard(firstCard));
        }
    }
    pushDealt(null, null, dealerCards[1]);
    for (const seat of seatPlans) {
        const firstHand = seat.hands[0];
        const secondCard = firstHand?.cards[1];
        if (firstHand !== undefined && secondCard !== undefined) {
            pushDealt(seat.seatIndex, firstHand.handId, dealtCard(secondCard));
        }
    }
    for (const seat of seatPlans) {
        const firstHand = seat.hands[0];
        if (firstHand !== undefined) {
            for (let cardIndex = 2; cardIndex < firstHand.cards.length; cardIndex++) {
                pushDealt(seat.seatIndex, firstHand.handId, dealtCard(firstHand.cards[cardIndex]));
            }
        }
        for (let handIndex = 1; handIndex < seat.hands.length; handIndex++) {
            const hand = seat.hands[handIndex];
            if (hand === undefined) {
                continue;
            }
            for (const card of hand.cards) {
                pushDealt(seat.seatIndex, hand.handId, dealtCard(card));
            }
        }
    }

    return events;
}

/** Builds the deterministic scripted table used by the seven-seat and six-seat layout prototype. */
export function buildPreviewSnapshot(seatCount: 6 | 7 = 7, localSeatIndex = CENTRE_SEAT_SLOT): MultiSeatPreviewData {
    const seatPlans = planSeats(seatCount);
    const seats = seatPlans.map((plan) => buildSeatView(plan, localSeatIndex));
    const dealerCards: [PublicCardDto, PublicCardDto] = [
        hiddenCard(PREVIEW_DEALER_HOLE_ID),
        faceUpCard(PREVIEW_DEALER_UP_ID, Suit.Spades, Rank.Ace),
    ];
    const dealEvents = buildDealEvents(seatPlans, dealerCards);
    const localSeat = seats.find((seat) => seat.seatIndex === localSeatIndex);
    const localActiveHandId = localSeat?.activeHandId ?? null;
    const snapshot: PublicTableSnapshot = {
        protocolVersion: PROTOCOL_VERSION,
        tableId: PREVIEW_TABLE_ID,
        maxSeats: seatCount,
        seq: 1,
        phase: "PlayerTurns",
        roundId: PREVIEW_ROUND_ID,
        roundNumber: 1,
        shoeCardsRemaining: PREVIEW_SHOE_CARDS_REMAINING,
        rules: DEFAULT_RULES_CONFIG,
        dealer: buildDealerView(dealerCards),
        seats,
        actingSeatIndex: localSeatIndex,
        actingHandId: localActiveHandId,
        phaseDeadlineMs: PREVIEW_SERVER_NOW_MS + PREVIEW_TURN_DEADLINE_MS,
        serverNowMs: PREVIEW_SERVER_NOW_MS,
    };
    return { snapshot, dealEvents, localSeatIndex };
}

/**
 * Keeps hands and seats but empties the cards, so replaying `dealEvents` animates the same table.
 * The shoe count is raised by the number of replayed deals to end where the final snapshot starts.
 */
export function buildPreviewDealStartSnapshot(
    snapshot: PublicTableSnapshot,
    dealEventCount: number,
): PublicTableSnapshot {
    return {
        ...snapshot,
        shoeCardsRemaining: snapshot.shoeCardsRemaining + dealEventCount,
        dealer: {
            ...snapshot.dealer,
            cards: [],
            visibleScore: 0,
            visibleIsSoft: false,
            holeCardRevealed: false,
        },
        seats: snapshot.seats.map((seat) => ({
            ...seat,
            hands: seat.hands.map((hand) => ({ ...hand, cards: [] })),
        })),
    };
}

function disableHitTesting(control: Control): void {
    control.isHitTestVisible = false;
    if (control instanceof Container) {
        for (const child of control.children) {
            disableHitTesting(child);
        }
    }
}

/**
 * Draws compact seat labels, bet/total badges, active-turn highlight and a corner toggle bar over
 * the projected 3D seat anchors, so a landscape phone can be checked without a network table.
 */
export class MultiSeatPreviewOverlay {
    private readonly snapshot: PublicTableSnapshot;
    private readonly guiRoot: AdvancedDynamicTexture;
    private readonly hud: SeatHudUI;
    private readonly bettingPanel: Rectangle;
    private readonly bettingPanelButton: Button;
    private bettingPanelVisible = false;
    private disposed = false;

    constructor(
        tableRoot: TransformNode,
        snapshot: PublicTableSnapshot,
        localSeatIndex: number,
        callbacks: MultiSeatPreviewCallbacks,
    ) {
        this.snapshot = snapshot;
        const localSeatId = snapshot.seats.find((seat) => seat.seatIndex === localSeatIndex)?.seatId ?? null;
        const seats = snapshot.seats.map((seat) => buildSeatBadge(seat, snapshot, localSeatId));
        this.guiRoot = createGuiRoot(tableRoot.getScene(), "MultiSeatPreviewUI");
        this.hud = new SeatHudUI(this.guiRoot, tableRoot, () => ({
            seats,
            maxSeats: snapshot.maxSeats,
            localSeatIndex,
            phase: snapshot.phase,
        }));

        this.bettingPanel = this.createBettingPanel();
        this.bettingPanelButton = this.createToolbar(callbacks);
    }

    private createBettingPanel(): Rectangle {
        const panel = createThemedPanel("multiSeatPreviewBettingPanel", `${PREVIEW_PANEL_WIDTH}px`);
        panel.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        panel.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        panel.isVisible = false;
        panel.isHitTestVisible = false;

        const stack = new StackPanel("multiSeatPreviewBettingStack");
        stack.width = "324px";
        stack.paddingTop = "22px";
        stack.paddingBottom = "24px";
        panel.addControl(stack);

        const heading = new TextBlock("multiSeatPreviewBetTitle", "Place your bet");
        heading.height = "48px";
        heading.fontFamily = Theme.signFontFamily;
        heading.fontSize = 32;
        heading.color = Theme.color.text;
        heading.shadowColor = Theme.color.glowNeon;
        heading.shadowBlur = 10;
        stack.addControl(heading);

        const amount = new TextBlock("multiSeatPreviewBetAmount", `$${PREVIEW_BET_CHIPS}`);
        amount.height = "56px";
        amount.fontFamily = Theme.displayFontFamily;
        amount.fontSize = 40;
        amount.color = Theme.color.text;
        amount.shadowColor = Theme.color.glowAccent;
        amount.shadowBlur = 14;
        stack.addControl(amount);

        const hint = createLabel("multiSeatPreviewBetHint", "Tap to add · hold or right-click to remove");
        hint.fontSize = 13;
        hint.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        stack.addControl(hint);
        stack.addControl(createSpacer("12px"));

        const chipLabels = ["$10", "$25", "$50", "$100"];
        const chipButtons = chipLabels.map((label, index) =>
            createThemedButton(`multiSeatPreviewChip${index}`, label, "secondary", "64px"),
        );
        stack.addControl(createRow("multiSeatPreviewChips", PREVIEW_ROW_BUTTON_HEIGHT, 8, chipButtons));
        stack.addControl(createSpacer("18px"));

        const clearButton = createThemedButton("multiSeatPreviewClear", "Clear", "secondary", "100%");
        const confirmButton = createThemedButton("multiSeatPreviewConfirm", "Confirm Bet", "primary", "100%");
        stack.addControl(
            createEqualRow("multiSeatPreviewBetButtons", PREVIEW_ROW_BUTTON_HEIGHT, 10, [clearButton, confirmButton]),
        );

        disableHitTesting(panel);
        this.guiRoot.addControl(panel);
        return panel;
    }

    private createToolbar(callbacks: MultiSeatPreviewCallbacks): Button {
        const bettingButton = createThemedButton("multiSeatPreviewBettingBtn", "Betting Panel", "secondary", "154px");
        bettingButton.onPointerUpObservable.add(() => this.toggleBettingPanel());
        const sixButton = createThemedButton(
            "multiSeatPreviewSixBtn",
            "6 Seats",
            this.snapshot.maxSeats === 6 ? "primary" : "secondary",
            "104px",
        );
        sixButton.onPointerUpObservable.add(() => callbacks.onSelectSeats(6));
        const sevenButton = createThemedButton(
            "multiSeatPreviewSevenBtn",
            "7 Seats",
            this.snapshot.maxSeats === 7 ? "primary" : "secondary",
            "104px",
        );
        sevenButton.onPointerUpObservable.add(() => callbacks.onSelectSeats(7));
        const replayButton = createThemedButton("multiSeatPreviewReplayBtn", "Replay Deal", "secondary", "134px");
        replayButton.onPointerUpObservable.add(() => callbacks.onReplayDeal());
        const closeButton = createThemedButton("multiSeatPreviewCloseBtn", "Close", "danger", "92px");
        closeButton.onPointerUpObservable.add(() => callbacks.onClose());

        const buttons = [bettingButton, sixButton, sevenButton, replayButton, closeButton];
        const buttonWidths = [154, 104, 104, 134, 92];
        const toolbarWidth =
            buttonWidths.reduce((sum, width) => sum + width, 0) + TOOLBAR_GAP * (buttonWidths.length - 1);
        const toolbar = createRow("multiSeatPreviewToolbar", PREVIEW_ROW_BUTTON_HEIGHT, TOOLBAR_GAP, buttons);
        toolbar.width = `${toolbarWidth}px`;
        toolbar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        toolbar.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        toolbar.left = "12px";
        toolbar.top = "12px";
        this.guiRoot.addControl(toolbar);
        return bettingButton;
    }

    private toggleBettingPanel(): void {
        this.bettingPanelVisible = !this.bettingPanelVisible;
        this.bettingPanel.isVisible = this.bettingPanelVisible;
        applyButtonVariant(this.bettingPanelButton, this.bettingPanelVisible ? "primary" : "secondary");
    }

    public dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.hud.dispose();
        this.guiRoot.dispose();
        Logger.debug("[MultiSeatPreview] Overlay disposed.");
    }
}
