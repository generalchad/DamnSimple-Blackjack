import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import type { PlayerHandInfo } from "../game/BlackjackGame";
import { Suit } from "../game/Card";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { Theme } from "./Theme";
import { describeSeatOutcome } from "./SeatBadgeStatus";
import { StatusStrip, TableMessage, addReadoutText, createReadoutFrame } from "./StatusStrip";

const PIPS: Record<Suit, string> = {
    [Suit.Clubs]: "♣",
    [Suit.Diamonds]: "♦",
    [Suit.Hearts]: "♥",
    [Suit.Spades]: "♠",
};

/** Upright personal information stays readable even from the ends of the rail. */
export class OnlineReadouts {
    private readonly strip: StatusStrip;
    private readonly hand: Rectangle;
    private readonly caption: TextBlock;
    private readonly score: TextBlock;
    private readonly splits: TextBlock;
    private readonly tiles: Rectangle[] = [];
    private cardKey = "";

    public constructor(layer: Container) {
        this.strip = new StatusStrip(layer, "onlineStatus");
        this.hand = createReadoutFrame("onlineHand");
        layer.addControl(this.hand);
        this.hand.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        this.hand.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        this.hand.left = "140px";
        this.hand.top = "15px";
        this.caption = addReadoutText(this.hand, "playerCaption", 15);
        this.score = addReadoutText(this.hand, "playerScore", 36);
        for (const part of [this.caption, this.score]) {
            part.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
            part.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
            part.width = "126px";
        }
        this.caption.color = Theme.color.brass;
        this.caption.height = "24px";
        this.caption.top = "7px";
        this.score.top = "28px";
        this.score.height = "48px";
        this.splits = addReadoutText(this.hand, "onlineSplitTotals", 17);
        this.splits.color = Theme.color.text;
        this.splits.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
        this.splits.height = "32px";
    }

    public updateStatus(message: TableMessage | null): void {
        this.strip.show(message);
    }

    public updateHand(hands: readonly PlayerHandInfo[], index: number, caption: string, score: string): void {
        const cards = hands[index]?.cards.filter((card) => card.isFaceUp()) ?? [];
        this.hand.isVisible = cards.length > 0;
        this.caption.text = caption;
        this.score.text = score;
        this.splits.isVisible = hands.length > 1;
        this.hand.height = hands.length > 1 ? "114px" : "84px";
        this.splits.text = hands
            .map((hand, i) => {
                const result = describeSeatOutcome([hand.result]);
                const value = result ?? (hand.cards.length ? HandEvaluator.calculateScore(hand.cards).score : "–");
                return `H${i + 1}  ${value}`;
            })
            .join("     ");
        // The session rebuilds Card objects on every tick. Only repaint changed faces.
        const key = `${hands.length}:${cards.map((card) => card.getCid()).join(",")}`;
        if (key === this.cardKey) {
            return;
        }
        this.cardKey = key;
        for (const tile of this.tiles) {
            tile.dispose();
        }
        this.tiles.length = 0;
        // Leave room for the status strip even at the largest UI scale.
        const step = Math.min(54, 214 / Math.max(cards.length, 1));
        this.hand.width = `${Math.max(hands.length > 1 ? 354 : 0, 138 + cards.length * step)}px`;
        cards.forEach((card, i) => {
            const tile = new Rectangle(`onlineCard${i}`);
            tile.isHitTestVisible = false;
            tile.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
            tile.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
            tile.top = "10px";
            tile.left = `${126 + i * step}px`;
            tile.width = `${step - 3}px`;
            tile.height = "62px";
            tile.cornerRadius = 6;
            tile.background = Theme.color.signFace;
            tile.thickness = 0;
            const face = addReadoutText(tile, `onlineFace${i}`, Math.min(25, step * 0.63));
            const suit = card.getSuit();
            face.text = `${card.getRank()}\n${PIPS[suit]}`;
            face.color = suit === Suit.Hearts || suit === Suit.Diamonds ? Theme.color.signRed : Theme.color.page;
            this.tiles.push(tile);
            this.hand.addControl(tile);
        });
    }
}
