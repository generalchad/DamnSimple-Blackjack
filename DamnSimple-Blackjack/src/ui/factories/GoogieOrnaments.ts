import { Image } from "@babylonjs/gui";
import { paintStarburst } from "../Motifs";

const SUPERSAMPLE = 4;
const STARBURST_INNER_RATIO = 0.4;
const DEFAULT_POINTS = 4;

const dataUrlCache = new Map<string, string>();

/** A Googie starburst ornament as a Babylon GUI image, painted once per size, colour, and point count. */
export function createStarburst(name: string, sizePx: number, color: string, points: number = DEFAULT_POINTS): Image {
    const image = new Image(name, getStarburstDataUrl(sizePx, color, points));
    image.width = `${sizePx}px`;
    image.height = `${sizePx}px`;
    image.stretch = Image.STRETCH_UNIFORM;
    image.isHitTestVisible = false;
    return image;
}

/** Updates a starburst image to a cached data URL for the given colour. */
export function setStarburstColor(image: Image, sizePx: number, color: string, points: number = DEFAULT_POINTS): void {
    image.source = getStarburstDataUrl(sizePx, color, points);
}

function getStarburstDataUrl(sizePx: number, color: string, points: number): string {
    const roundedPoints = Math.round(points);
    const cacheKey = `${sizePx}|${color}|${roundedPoints}`;
    const cached = dataUrlCache.get(cacheKey);
    if (cached !== undefined) {
        return cached;
    }

    const canvas = document.createElement("canvas");
    const canvasSize = Math.max(8, Math.round(sizePx * SUPERSAMPLE));
    canvas.width = canvas.height = canvasSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        return "";
    }

    const center = canvasSize / 2;
    const outerRadius = canvasSize * 0.46;
    paintStarburst(ctx, center, center, outerRadius, outerRadius * STARBURST_INNER_RATIO, roundedPoints, color);
    const dataUrl = canvas.toDataURL();
    dataUrlCache.set(cacheKey, dataUrl);
    return dataUrl;
}
