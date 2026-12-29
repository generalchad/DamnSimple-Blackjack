import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { TABLE_STATUS_TONES, TableStatusTone } from "../scenes/components/TableStatusModel";
import { Theme } from "./Theme";
import { STATUS_SIGN } from "./TopBarLayout";

const TOP_PX = 15;
const HEIGHT_PX = 68;
/** The part of the screen's top that the strip needs. */
export const STATUS_STRIP_ROOM_PX = TOP_PX + HEIGHT_PX;

/** What the table is saying, such as whose turn it is and how long is left. */
export interface TableMessage {
    /** One line or two. */
    text: string;
    tone: TableStatusTone;
}

/** Puts a sign at the top of the screen. Connection notices and routine prompts share this space, one at a time. */
export function positionStatusSign(sign: Rectangle): void {
    sign.width = `${STATUS_SIGN.widthPx}px`;
    sign.left = `${STATUS_SIGN.offsetPx}px`;
    sign.top = `${TOP_PX}px`;
    sign.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    sign.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
}

/** An upright sign with the table's message, which stays readable from any seat. */
export class StatusStrip {
    private readonly strip: Rectangle;
    private readonly message: TextBlock;

    public constructor(parent: Container, name: string) {
        this.strip = createReadoutFrame(`${name}Strip`);
        positionStatusSign(this.strip);
        this.strip.height = `${HEIGHT_PX}px`;
        parent.addControl(this.strip);
        this.message = addReadoutText(this.strip, `${name}Text`, 29);
        for (const side of [-1, 1]) {
            const star = addReadoutText(this.strip, `${name}Star${side}`, 30);
            star.text = "✦";
            star.color = Theme.color.brass;
            star.left = `${side * 226}px`;
        }
    }

    /** Shows a message, or hides the strip when there is none. */
    public show(message: TableMessage | null): void {
        this.strip.isVisible = message !== null && message.text !== "";
        if (message === null) {
            return;
        }
        const style = TABLE_STATUS_TONES[message.tone];
        this.message.text = message.text;
        this.message.fontSize = message.text.length > 28 || message.text.includes("\n") ? 20 : 27;
        this.message.color = style.text;
        this.message.shadowBlur = style.glowBlur;
        this.message.shadowColor = style.glow;
        this.strip.color = style.starburst;
    }
}

export function createReadoutFrame(name: string): Rectangle {
    const frame = new Rectangle(name);
    frame.isHitTestVisible = false;
    frame.background = Theme.color.surface;
    frame.color = Theme.color.border;
    frame.thickness = 2;
    frame.cornerRadius = Theme.radius.control;
    frame.shadowColor = Theme.color.shadow;
    frame.shadowBlur = 12;
    return frame;
}

export function addReadoutText(parent: Rectangle, name: string, size: number): TextBlock {
    const text = new TextBlock(name);
    text.fontFamily = Theme.displayFontFamily;
    text.fontSize = size;
    text.color = Theme.color.text;
    text.isHitTestVisible = false;
    parent.addControl(text);
    return text;
}
