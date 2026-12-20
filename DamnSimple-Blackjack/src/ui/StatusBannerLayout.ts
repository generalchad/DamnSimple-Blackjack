import { UI_IDEAL_WIDTH } from "../Constants";
import { Theme } from "./Theme";

export type StatusBannerTone = "neutral" | "turn" | "highlight" | "loss";

export interface StatusBannerToneStyle {
    readonly outerBorder: string;
    readonly innerBorder: string;
    readonly starburst: string;
    readonly text: string;
    readonly glow: string;
    readonly glowBlur: number;
    readonly textGlow: string;
    readonly textGlowBlur: number;
}

export const STATUS_BANNER_TONES: Record<StatusBannerTone, StatusBannerToneStyle> = {
    neutral: {
        outerBorder: Theme.color.brass,
        innerBorder: "rgba(214, 170, 92, 0.35)",
        starburst: Theme.color.brass,
        text: Theme.color.text,
        glow: Theme.color.shadow,
        glowBlur: 14,
        textGlow: "transparent",
        textGlowBlur: 0,
    },
    turn: {
        outerBorder: Theme.color.brass,
        innerBorder: Theme.color.accent,
        starburst: Theme.color.accent,
        text: Theme.color.text,
        glow: Theme.color.glowAccent,
        glowBlur: 16,
        textGlow: Theme.color.glowAccent,
        textGlowBlur: 8,
    },
    highlight: {
        outerBorder: Theme.color.mustard,
        innerBorder: Theme.color.bulbLit,
        starburst: Theme.color.mustard,
        text: Theme.color.bulbLit,
        glow: Theme.color.bulbGlow,
        glowBlur: 20,
        textGlow: Theme.color.bulbGlow,
        textGlowBlur: 10,
    },
    loss: {
        outerBorder: Theme.color.brass,
        innerBorder: Theme.color.danger,
        starburst: Theme.color.danger,
        text: Theme.color.text,
        glow: "rgba(232, 80, 91, 0.45)",
        glowBlur: 16,
        textGlow: "rgba(232, 80, 91, 0.40)",
        textGlowBlur: 6,
    },
};

export const STATUS_BANNER = {
    topVpx: 15,
    heightVpx: 56,
    cornerRadius: 18,
    innerInsetVpx: 4,
    sidePaddingVpx: 16,
    starburstSizeVpx: 18,
    chromeWidthVpx: 112,
    minWidthVpx: 240,
    maxWidthCapVpx: 620,
    /** Clears the top-right funds panel (72px offset + 260px width + 20px gap) symmetrically from center. */
    sideHudReserveVpx: 352,
    baseFontSize: 24,
    minFontSize: 16,
    charWidthFactor: 0.66,
    connectionBannerGapVpx: 10,
} as const;

export interface StatusBannerLayout {
    readonly width: number;
    readonly innerWidth: number;
    readonly innerHeight: number;
    readonly fontSize: number;
}

/**
 * Computes compact, centered dimensions for the top-bar status plaque so it hugs short
 * labels, scales down long online messages, and stays clear of the corner HUD panels.
 */
export function computeStatusBannerLayout(text: string, idealWidth: number): StatusBannerLayout {
    const safeIdealWidth = Number.isFinite(idealWidth) && idealWidth > 0 ? idealWidth : UI_IDEAL_WIDTH;
    const maxAvailableWidth = Math.max(
        STATUS_BANNER.minWidthVpx,
        Math.min(STATUS_BANNER.maxWidthCapVpx, Math.floor(safeIdealWidth - STATUS_BANNER.sideHudReserveVpx * 2)),
    );
    const charCount = text.trim().length;
    const desiredWidth = Math.ceil(
        STATUS_BANNER.chromeWidthVpx + charCount * STATUS_BANNER.baseFontSize * STATUS_BANNER.charWidthFactor,
    );
    const width = Math.max(STATUS_BANNER.minWidthVpx, Math.min(maxAvailableWidth, desiredWidth));

    const textBudget = Math.max(1, width - STATUS_BANNER.chromeWidthVpx);
    const fitsBaseFont =
        charCount === 0 || charCount * STATUS_BANNER.baseFontSize * STATUS_BANNER.charWidthFactor <= textBudget;
    const fontSize = fitsBaseFont
        ? STATUS_BANNER.baseFontSize
        : Math.max(STATUS_BANNER.minFontSize, Math.floor(textBudget / (charCount * STATUS_BANNER.charWidthFactor)));

    const innerWidth = Math.max(1, width - STATUS_BANNER.innerInsetVpx * 2);
    const innerHeight = STATUS_BANNER.heightVpx - STATUS_BANNER.innerInsetVpx * 2;

    return { width, innerWidth, innerHeight, fontSize };
}

/** Vertical top offset for the online connection banner so it stacks cleanly below the status plaque. */
export function connectionBannerTopVpx(statusVisible: boolean): number {
    return statusVisible
        ? STATUS_BANNER.topVpx + STATUS_BANNER.heightVpx + STATUS_BANNER.connectionBannerGapVpx
        : STATUS_BANNER.topVpx;
}
