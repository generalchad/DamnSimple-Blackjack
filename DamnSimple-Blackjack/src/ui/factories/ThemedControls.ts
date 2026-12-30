import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Grid } from "@babylonjs/gui/2D/controls/grid";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { TextBlock, TextWrapping } from "@babylonjs/gui/2D/controls/textBlock";
import { announce } from "../Announcer";
import { Theme } from "../Theme";
import { FLOOR_MAP_BUTTON, floorMapButtonSize, SETTINGS_BUTTON, settingsButtonSize } from "../TopBarLayout";
import { viewportCssSize } from "../ViewportSize";
import { createStarburst } from "./GoogieOrnaments";

/** How a button looks. A new look is one row here. */
const ButtonVariants = {
    /** The action the panel exists for. */
    primary: {
        background: Theme.color.accent,
        text: Theme.color.onAccent,
        border: "transparent",
        borderThickness: 0,
        glow: Theme.color.glowAccent,
        glowBlur: 14,
    },
    /** Anything else, including an unselected option. */
    secondary: {
        background: Theme.color.surfaceRaised,
        text: Theme.color.text,
        border: Theme.color.border,
        borderThickness: 2,
        glow: "transparent",
        glowBlur: 0,
    },
    /** An action that throws something away. */
    danger: {
        background: Theme.color.danger,
        text: Theme.color.onDanger,
        border: "transparent",
        borderThickness: 0,
        glow: "transparent",
        glowBlur: 0,
    },
    /** A sign or accent action in flamingo neon. */
    neon: {
        background: Theme.color.neon,
        text: Theme.color.onNeon,
        border: "transparent",
        borderThickness: 0,
        glow: Theme.color.glowNeon,
        glowBlur: 14,
    },
    /** A button set into the welcome sign's cream face, lettered like the sign. */
    sign: {
        background: Theme.color.signBlue,
        text: Theme.color.signFace,
        border: Theme.color.mustard,
        borderThickness: 3,
        glow: Theme.color.bulbGlow,
        glowBlur: 12,
    },
};
export type ButtonVariant = keyof typeof ButtonVariants;

const BUTTON_HEIGHT = "46px";
const BUTTON_FONT_SIZE = 17;
/** How much of the settings button the gear fills. */
const GEAR_SHARE = 0.52;
export const DISABLED_ALPHA = 0.4;

export function createThemedButton(name: string, label: string, variant: ButtonVariant, width: string): Button {
    const button = Button.CreateSimpleButton(name, label);
    button.width = width;
    button.height = BUTTON_HEIGHT;
    button.cornerRadius = Theme.radius.control;
    button.fontFamily = Theme.displayFontFamily;
    button.fontSize = BUTTON_FONT_SIZE;
    applyButtonVariant(button, variant);
    return button;
}

/**
 * Opens the casino's floor map. It stands at the top of the screen, some pixels from the left, and keeps itself
 * large enough to tap when the screen or the UI scale changes.
 */
export function createFloorMapButton(root: AdvancedDynamicTexture, leftPx: number, onOpen: () => void): Button {
    const button = createThemedButton("floorMapButton", "Floor Map", "secondary", `${FLOOR_MAP_BUTTON.widthPx}px`);
    // It can stand in front of anything, so nothing may show through.
    button.background = Theme.color.surface;
    button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    button.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    button.left = `${leftPx}px`;
    button.top = "15px";
    button.onPointerUpObservable.add(onOpen);
    fitToScreen(button, root, (viewportWidthCss) => {
        const size = floorMapButtonSize(viewportWidthCss, root.idealWidth, leftPx);
        button.width = `${size.width}px`;
        button.height = `${size.height}px`;
        button.fontSize = `${size.fontSize}px`;
    });
    return button;
}

/**
 * Puts a button under the one for the floor map, as large as that one.
 * @param row How many buttons are above it, with the one for the floor map.
 */
export function placeUnderFloorMap(button: Button, root: AdvancedDynamicTexture, leftPx: number, row: number): void {
    button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    button.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    button.left = `${leftPx}px`;
    fitToScreen(button, root, (viewportWidthCss) => {
        const size = floorMapButtonSize(viewportWidthCss, root.idealWidth, leftPx);
        button.top = `${15 + row * (size.height + FLOOR_MAP_BUTTON.gapPx)}px`;
        button.width = `${size.width}px`;
        button.height = `${size.height}px`;
        button.fontSize = `${size.fontSize}px`;
    });
}

/** Whether a table is seen from above, and the way to change that. */
export interface TableViewSwitch {
    readonly isAbove: boolean;
    change(): void;
}

/** Changes between the player's own eyes and the view from above, at a table. */
export function createTableViewButton(
    root: AdvancedDynamicTexture,
    leftPx: number,
    view: TableViewSwitch,
): { readonly button: Button; readonly press: () => void } {
    const button = createThemedButton("tableViewButton", "", "secondary", `${FLOOR_MAP_BUTTON.widthPx}px`);
    // It can stand in front of anything, so nothing may show through.
    button.background = Theme.color.surface;
    const label = (): void => {
        if (button.textBlock) {
            button.textBlock.text = view.isAbove ? "My Own Eyes" : "From Above";
        }
    };
    const press = (): void => {
        view.change();
        label();
        announce(view.isAbove ? "You see the table from above." : "You see the table from your seat.");
    };
    label();
    placeUnderFloorMap(button, root, leftPx, 1);
    button.onPointerUpObservable.add(press);
    return { button, press };
}

/** Sizes a control before each layout, for as long as it exists, so that it follows the screen and the UI scale. */
export function fitToScreen(
    control: Control,
    root: AdvancedDynamicTexture,
    fit: (viewportWidthCss: number) => void,
): void {
    const fitter = root.onBeginLayoutObservable.add(() => {
        const engine = root.getScene()?.getEngine();
        if (engine !== undefined) {
            fit(viewportCssSize(engine).width);
        }
    });
    control.onDisposeObservable.add(() => root.onBeginLayoutObservable.remove(fitter));
}

/** The gear in the top right corner of the screen, which stays large enough to tap. */
export function createSettingsButton(root: AdvancedDynamicTexture, onOpen: () => void): Button {
    const button = Button.CreateSimpleButton("settingsButton", "⚙️");
    button.background = Theme.color.surface;
    button.color = Theme.color.brass;
    button.thickness = 2;
    button.fontFamily = Theme.fontFamily;
    button.shadowColor = Theme.color.shadow;
    button.shadowBlur = 12;
    button.shadowOffsetY = 4;
    if (button.textBlock) {
        button.textBlock.color = Theme.color.text;
    }
    button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    button.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    button.top = `${SETTINGS_BUTTON.topPx}px`;
    button.left = `${-SETTINGS_BUTTON.rightPx}px`;
    button.onPointerUpObservable.add(onOpen);
    fitToScreen(button, root, (viewportWidthCss) => {
        const size = settingsButtonSize(viewportWidthCss, root.idealWidth);
        button.width = `${size}px`;
        button.height = `${size}px`;
        button.cornerRadius = size / 2;
        button.fontSize = Math.round(size * GEAR_SHARE);
    });
    return button;
}

export function applyButtonVariant(button: Button, variant: ButtonVariant): void {
    const look = ButtonVariants[variant];
    button.background = look.background;
    // Babylon paints a disabled control in disabledColor; keep the hue and let alpha say "disabled".
    button.disabledColor = look.background;
    button.color = look.border;
    button.thickness = look.borderThickness;
    button.shadowColor = look.glow;
    button.shadowBlur = look.glowBlur;
    button.shadowOffsetX = 0;
    button.shadowOffsetY = 0;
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
    panel.thickness = 2;
    panel.color = Theme.color.border;
    panel.shadowColor = Theme.color.shadow;
    panel.shadowBlur = 48;
    panel.shadowOffsetY = 16;
    return panel;
}

export function createHeading(name: string, text: string, fontSize: number): TextBlock {
    const heading = createText(name, text, fontSize, Theme.color.text);
    heading.fontFamily = Theme.signFontFamily;
    heading.shadowColor = Theme.color.glowNeon;
    heading.shadowBlur = 10;
    return heading;
}

/** A heading flanked by brass starbursts, for panel titles and dialog titles. */
export function createSignHeading(
    name: string,
    text: string,
    fontSize: number,
    starburstSizePx: number = Math.round(fontSize * 0.8),
): Grid {
    const heightPx = Math.max(Math.round(fontSize * 1.8), starburstSizePx);
    const row = new Grid(`${name}SignHeading`);
    row.width = "100%";
    row.height = `${heightPx}px`;
    row.addColumnDefinition(starburstSizePx, true);
    row.addColumnDefinition(1);
    row.addColumnDefinition(starburstSizePx, true);

    const leftStar = createStarburst(`${name}StarLeft`, starburstSizePx, Theme.color.brass);
    leftStar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    leftStar.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    row.addControl(leftStar, 0, 0);

    const heading = createHeading(name, text, fontSize);
    heading.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    heading.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    row.addControl(heading, 0, 1);

    const rightStar = createStarburst(`${name}StarRight`, starburstSizePx, Theme.color.brass);
    rightStar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    rightStar.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    row.addControl(rightStar, 0, 2);

    return row;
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
