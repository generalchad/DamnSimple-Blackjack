import { AdvancedDynamicTexture, Control, Rectangle, TextBlock } from "@babylonjs/gui";
import type { PlayerHandInfo } from "../game/BlackjackGame";
import { Suit } from "../game/Card";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { TABLE_STATUS_TONES, TableStatusTone } from "../scenes/components/TableStatusModel";
import { Theme } from "./Theme";
import { describeSeatOutcome } from "./SeatBadgeStatus";

const PIPS: Record<Suit, string> = {
    [Suit.Clubs]: "♣",
    [Suit.Diamonds]: "♦",
    [Suit.Hearts]: "♥",
    [Suit.Spades]: "♠",
};

/** Connection notices and routine prompts share this space, one at a time. */
export function positionOnlineBanner(banner: Rectangle): void {
    banner.width = "510px";
    banner.left = "74px";
    banner.top = "15px";
    banner.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    banner.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
}

function label(parent: Rectangle, name: string, size: number): TextBlock {
    const text = new TextBlock(name);
    text.fontFamily = Theme.displayFontFamily;
    text.fontSize = size;
    text.color = Theme.color.text;
    text.isHitTestVisible = false;
    parent.addControl(text);
    return text;
}

function panel(texture: AdvancedDynamicTexture, name: string): Rectangle {
    const frame = new Rectangle(name);
    frame.isHitTestVisible = false;
    frame.background = Theme.color.surface;
    frame.color = Theme.color.border;
    frame.thickness = 2;
    frame.cornerRadius = Theme.radius.control;
    frame.shadowColor = Theme.color.shadow;
    frame.shadowBlur = 12;
    texture.addControl(frame);
    return frame;
}

/** Upright personal information stays readable even from the ends of the rail. */
export class OnlineReadouts {
    private readonly strip: Rectangle;
    private readonly message: TextBlock;
    private readonly hand: Rectangle;
    private readonly caption: TextBlock;
    private readonly score: TextBlock;
    private readonly splits: TextBlock;
    private readonly tiles: Rectangle[] = [];
    private cardKey = "";

    public constructor(texture: AdvancedDynamicTexture) {
        this.strip = panel(texture, "onlineStatusStrip");
        positionOnlineBanner(this.strip);
        this.strip.height = "68px";
        this.message = label(this.strip, "onlineStatusText", 29);
        for (const side of [-1, 1]) {
            const star = label(this.strip, `statusStar${side}`, 30);
            star.text = "✦";
            star.color = Theme.color.brass;
            star.left = `${side * 226}px`;
        }

        this.hand = panel(texture, "onlineHand");
        this.hand.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        this.hand.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        this.hand.left = "140px";
        this.hand.top = "15px";
        this.caption = label(this.hand, "playerCaption", 15);
        this.score = label(this.hand, "playerScore", 36);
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
        this.splits = label(this.hand, "onlineSplitTotals", 17);
        this.splits.color = Theme.color.text;
        this.splits.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
        this.splits.height = "32px";
    }

    public updateStatus(text: string, tone: TableStatusTone, bannerVisible: boolean): void {
        this.strip.isVisible = text.length > 0 && !bannerVisible;
        const style = TABLE_STATUS_TONES[tone];
        this.message.text = text;
        this.message.fontSize = text.length > 28 ? 20 : 27;
        this.message.color = style.text;
        this.message.shadowBlur = style.glowBlur;
        this.message.shadowColor = style.glow;
        this.strip.color = style.starburst;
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
            const face = label(tile, `onlineFace${i}`, Math.min(25, step * 0.63));
            const suit = card.getSuit();
            face.text = `${card.getRank()}\n${PIPS[suit]}`;
            face.color = suit === Suit.Hearts || suit === Suit.Diamonds ? Theme.color.signRed : Theme.color.page;
            this.tiles.push(tile);
            this.hand.addControl(tile);
        });
    }
}
