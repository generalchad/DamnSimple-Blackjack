import { Button, Control, Grid, Rectangle, StackPanel, TextBlock, TextWrapping } from "@babylonjs/gui";
import { Theme } from "../Theme";

/** How a button looks. A new look is one row here. */
const ButtonVariants = {
    /** The action the panel exists for. */
    primary: { background: Theme.color.accent, text: Theme.color.onAccent, border: "transparent", weight: "600" },
    /** Anything else, including an unselected option. */
    secondary: {
        background: Theme.color.surfaceRaised,
        text: Theme.color.text,
        border: Theme.color.border,
        weight: "",
    },
    /** An action that throws something away. */
    danger: { background: Theme.color.danger, text: Theme.color.onDanger, border: "transparent", weight: "600" },
};
export type ButtonVariant = keyof typeof ButtonVariants;

const BUTTON_HEIGHT = "46px";
const BUTTON_FONT_SIZE = 17;
export const DISABLED_ALPHA = 0.4;

export function createThemedButton(name: string, label: string, variant: ButtonVariant, width: string): Button {
    const button = Button.CreateSimpleButton(name, label);
    button.width = width;
    button.height = BUTTON_HEIGHT;
    button.cornerRadius = Theme.radius.control;
    button.fontFamily = Theme.fontFamily;
    button.fontSize = BUTTON_FONT_SIZE;
    applyButtonVariant(button, variant);
    return button;
}

export function applyButtonVariant(button: Button, variant: ButtonVariant): void {
    const look = ButtonVariants[variant];
    button.background = look.background;
    // Babylon paints a disabled control in disabledColor; keep the hue and let alpha say "disabled".
    button.disabledColor = look.background;
    button.color = look.border;
    button.thickness = look.border === "transparent" ? 0 : 1;
    button.fontWeight = look.weight;
    if (button.textBlock) {
        button.textBlock.color = look.text;
    }
}

export function setButtonEnabled(button: Button, isEnabled: boolean): void {
    button.isEnabled = isEnabled;
    button.alpha = isEnabled ? 1 : DISABLED_ALPHA;
}

/** A rounded surface that sizes itself to its content. */
export function createThemedPanel(name: string, width: string): Rectangle {
    const panel = new Rectangle(name);
    panel.width = width;
    panel.adaptHeightToChildren = true;
    panel.background = Theme.color.surface;
    panel.cornerRadius = Theme.radius.panel;
    panel.thickness = 1;
    panel.color = Theme.color.border;
    panel.shadowColor = Theme.color.shadow;
    panel.shadowBlur = 40;
    panel.shadowOffsetY = 14;
    return panel;
}

export function createHeading(name: string, text: string, fontSize: number): TextBlock {
    const heading = createText(name, text, fontSize, Theme.color.text);
    heading.fontWeight = "600";
    return heading;
}

export function createLabel(name: string, text: string): TextBlock {
    return createText(name, text, 15, Theme.color.textMuted);
}

/**
 * Body copy that wraps to its parent's width and grows downward to fit.
 * It must keep the default 100% width: resizeToFit makes Babylon read a pixel width
 * as device pixels, so a pixel width would ignore the UI scale and overflow the panel.
 */
export function createBodyText(name: string, text: string): TextBlock {
    const body = createText(name, text, 18, Theme.color.textMuted);
    body.textWrapping = TextWrapping.WordWrap;
    body.resizeToFit = true;
    body.lineSpacing = "4px";
    return body;
}

export function createSpacer(height: string): Control {
    const spacer = new Control();
    spacer.height = height;
    return spacer;
}

/**
 * Lays controls out left to right with a gap between them. Each child needs a pixel width.
 * The gap is a spacer control because StackPanel.spacing is in device pixels: it does not
 * follow the UI scale, so a row sized to fill its panel overflows on a small screen.
 */
export function createRow(name: string, height: string, gapPx: number, children: Control[]): StackPanel {
    const row = new StackPanel(name);
    row.isVertical = false;
    row.height = height;
    children.forEach((child, index) => {
        if (index > 0) {
            const gap = new Control();
            gap.width = `${gapPx}px`;
            row.addControl(gap);
        }
        row.addControl(child);
    });
    return row;
}

/** Lays controls out left to right in equal shares of the parent's width, with a gap between them. */
export function createEqualRow(name: string, height: string, gapPx: number, children: Control[]): Grid {
    const row = new Grid(name);
    row.height = height;
    // Babylon rounds every share to a whole pixel, so together they can run a pixel past the row.
    // Clipped, that pixel is the last control's border.
    row.clipContent = false;
    row.clipChildren = false;
    children.forEach((child, index) => {
        if (index > 0) {
            row.addColumnDefinition(gapPx, true);
        }
        row.addColumnDefinition(1);
        child.width = "100%";
        row.addControl(child, 0, index * 2);
    });
    return row;
}

function createText(name: string, text: string, fontSize: number, color: string): TextBlock {
    const block = new TextBlock(name, text);
    block.fontFamily = Theme.fontFamily;
    block.fontSize = fontSize;
    block.color = color;
    block.height = `${Math.round(fontSize * 1.6)}px`;
    block.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    return block;
}
