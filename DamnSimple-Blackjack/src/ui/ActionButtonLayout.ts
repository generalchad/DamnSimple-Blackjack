import { UI_IDEAL_HEIGHT, UI_IDEAL_WIDTH } from "../Constants";

export interface ActionButtonLayoutInput {
    readonly viewportWidthCss: number;
    readonly viewportHeightCss: number;
    readonly idealWidth: number;
    readonly buttonCount: number;
}

export interface ActionButtonLayout {
    readonly buttonWidth: number;
    readonly buttonHeight: number;
    readonly buttonSpacing: number;
    readonly cornerRadius: number;
    readonly rightMargin: number;
    readonly keyBadgeSize: number;
    readonly keyBadgeGap: number;
    readonly keyFontSize: number;
    readonly actionFontSize: number;
    readonly tops: readonly number[];
}

export const ACTION_BUTTON_LAYOUT = {
    baseButtonHeightVpx: 72,
    buttonAspectRatio: 248 / 72,
    spacingToHeight: 12 / 72,
    minButtonHeightCss: 46,
    topClearanceVpx: 116,
    bottomMarginVpx: 20,
    maxWidthShare: 0.38,
    contentWidthShare: 0.88,
    keyBadgeHeightRatio: 0.48,
    keyBadgeGapRatio: 0.17,
    keyFontBadgeRatio: 0.52,
    actionFontHeightRatio: 0.36,
    longestLabelEmFactor: 6.7,
} as const;

/**
 * Computes responsive sizing and vertical positions for the right-hand action button stack
 * in GUI virtual pixels so buttons remain large and clear of the top HUD on every screen.
 */
export function computeActionButtonLayout(input: ActionButtonLayoutInput): ActionButtonLayout {
    const safeViewportWidthCss =
        Number.isFinite(input.viewportWidthCss) && input.viewportWidthCss > 0 ? input.viewportWidthCss : UI_IDEAL_WIDTH;
    const safeViewportHeightCss =
        Number.isFinite(input.viewportHeightCss) && input.viewportHeightCss > 0
            ? input.viewportHeightCss
            : UI_IDEAL_HEIGHT;
    const safeIdealWidth =
        Number.isFinite(input.idealWidth) && input.idealWidth > 0 ? input.idealWidth : UI_IDEAL_WIDTH;
    const count = Number.isFinite(input.buttonCount) ? Math.max(0, Math.floor(input.buttonCount)) : 0;

    const virtualPerCss = safeIdealWidth / safeViewportWidthCss;
    const virtualHeight = safeViewportHeightCss * virtualPerCss;
    const availableHeight = Math.max(
        1,
        virtualHeight - ACTION_BUTTON_LAYOUT.topClearanceVpx - ACTION_BUTTON_LAYOUT.bottomMarginVpx,
    );
    const desiredHeight = Math.max(
        ACTION_BUTTON_LAYOUT.baseButtonHeightVpx,
        ACTION_BUTTON_LAYOUT.minButtonHeightCss * virtualPerCss,
    );
    const stackUnits = count > 0 ? count + (count - 1) * ACTION_BUTTON_LAYOUT.spacingToHeight : 1;
    const maxHeightThatFits = availableHeight / stackUnits;

    let buttonHeight = Math.max(1, Math.round(Math.min(desiredHeight, maxHeightThatFits)));
    let buttonSpacing = count > 1 ? Math.max(2, Math.round(buttonHeight * ACTION_BUTTON_LAYOUT.spacingToHeight)) : 0;

    if (count > 0 && count * buttonHeight + (count - 1) * buttonSpacing > availableHeight) {
        if (count > 1) {
            buttonSpacing = Math.max(0, Math.floor((availableHeight - count * buttonHeight) / (count - 1)));
        }
        buttonHeight = Math.max(1, Math.floor((availableHeight - (count - 1) * buttonSpacing) / count));
    }

    const buttonWidth = Math.max(
        buttonHeight,
        Math.floor(
            Math.min(
                buttonHeight * ACTION_BUTTON_LAYOUT.buttonAspectRatio,
                safeIdealWidth * ACTION_BUTTON_LAYOUT.maxWidthShare,
            ),
        ),
    );
    const cornerRadius = Math.round(buttonHeight / 2);
    const rightMargin = Math.round(Math.min(24, Math.max(12, buttonHeight * 0.3)));
    const keyBadgeSize = Math.max(12, Math.round(buttonHeight * ACTION_BUTTON_LAYOUT.keyBadgeHeightRatio));
    const keyBadgeGap = Math.max(4, Math.round(buttonHeight * ACTION_BUTTON_LAYOUT.keyBadgeGapRatio));
    const keyFontSize = Math.max(10, Math.round(keyBadgeSize * ACTION_BUTTON_LAYOUT.keyFontBadgeRatio));
    const contentWidth = buttonWidth * ACTION_BUTTON_LAYOUT.contentWidthShare;
    const textColumnWidth = Math.max(1, contentWidth - keyBadgeSize - keyBadgeGap);
    const actionFontSize = Math.max(
        12,
        Math.round(
            Math.min(
                buttonHeight * ACTION_BUTTON_LAYOUT.actionFontHeightRatio,
                textColumnWidth / ACTION_BUTTON_LAYOUT.longestLabelEmFactor,
            ),
        ),
    );

    const totalStackHeight = count > 0 ? count * buttonHeight + (count - 1) * buttonSpacing : 0;
    const centeredTop = (virtualHeight - totalStackHeight) / 2;
    const maxStartTop = Math.max(
        ACTION_BUTTON_LAYOUT.topClearanceVpx,
        virtualHeight - ACTION_BUTTON_LAYOUT.bottomMarginVpx - totalStackHeight,
    );
    const startTop = Math.round(Math.min(Math.max(centeredTop, ACTION_BUTTON_LAYOUT.topClearanceVpx), maxStartTop));
    const tops = Array.from({ length: count }, (_, i) => startTop + i * (buttonHeight + buttonSpacing));

    return {
        buttonWidth,
        buttonHeight,
        buttonSpacing,
        cornerRadius,
        rightMargin,
        keyBadgeSize,
        keyBadgeGap,
        keyFontSize,
        actionFontSize,
        tops,
    };
}
