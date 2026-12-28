import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { formatChips } from "../../core/Money";
import { Theme } from "../Theme";
import { FUNDS_PANEL, fundsPanelRight, settingsButtonSize } from "../TopBarLayout";
import { createEqualRow, fitToScreen } from "./ThemedControls";

/** Between each side of the funds panel and what is in it. */
const SIDE_ROOM_PX = 16;

export interface FundsPanelParts {
    /** Takes more lines under the two amounts. */
    readonly stack: StackPanel;
    readonly funds: TextBlock;
    readonly second: TextBlock;
}

/** The panel beside the settings button, with the player's funds and one more amount that the game chooses. */
export function createFundsPanel(
    root: AdvancedDynamicTexture,
    layer: Container,
    secondName: string,
    secondCaption: string,
): FundsPanelParts {
    const panel = new Rectangle("fundsPanel");
    panel.width = `${FUNDS_PANEL.widthPx}px`;
    panel.adaptHeightToChildren = true;
    panel.cornerRadius = Theme.radius.control;
    panel.background = Theme.color.surface;
    panel.thickness = 2;
    panel.color = Theme.color.border;
    panel.shadowColor = Theme.color.shadow;
    panel.shadowBlur = 18;
    panel.shadowOffsetY = 6;
    panel.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    panel.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    panel.top = "15px";
    // The settings button shares the corner.
    fitToScreen(panel, root, (viewportWidthCss) => {
        panel.left = `${-fundsPanelRight(settingsButtonSize(viewportWidthCss, root.idealWidth))}px`;
    });
    layer.addControl(panel);

    const stack = new StackPanel("fundsStack");
    stack.paddingTop = "10px";
    stack.paddingBottom = "10px";
    panel.addControl(stack);

    const funds = createReadoutValue("fundsText", "");
    const second = createReadoutValue(`${secondName}Text`, "");
    const amounts = createEqualRow("fundsBetRow", "56px", 12, [
        createReadout("fundsReadout", createCaption("fundsCaption", "FUNDS"), funds),
        createReadout(`${secondName}Readout`, createCaption(`${secondName}Caption`, secondCaption), second),
    ]);
    // Padding on the stack would move this row without narrowing it, and push the second amount off the panel.
    amounts.width = `${FUNDS_PANEL.widthPx - 2 * SIDE_ROOM_PX}px`;
    stack.addControl(amounts);
    return { stack, funds, second };
}

/** Shown where a readout has nothing to count yet. */
export const NO_VALUE = "--";

/** Writes an amount into the funds panel, small enough to fit its half. */
export function showAmount(readout: TextBlock, chips: number, currencySign: string): void {
    readout.text = formatChips(chips, currencySign);
    // Only six figures with cents are this long.
    readout.fontSize = readout.text.length > 9 ? 20 : 24;
}

export function createReadout(name: string, caption: TextBlock, value: TextBlock): StackPanel {
    const readout = new StackPanel(name);
    readout.height = "56px";
    readout.addControl(caption);
    readout.addControl(value);
    return readout;
}

export function createCaption(name: string, text: string): TextBlock {
    const caption = new TextBlock(name, text);
    caption.color = Theme.color.brass;
    caption.fontFamily = Theme.displayFontFamily;
    caption.fontSize = 12;
    caption.height = "16px";
    caption.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    return caption;
}

export function createReadoutValue(name: string, text: string): TextBlock {
    const value = new TextBlock(name, text);
    value.color = Theme.color.text;
    value.fontFamily = Theme.displayFontFamily;
    value.fontSize = 24;
    value.height = "32px";
    value.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    return value;
}
