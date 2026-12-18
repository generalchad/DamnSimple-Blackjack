const SVG_DATA_URI_PREFIX = "data:image/svg+xml,";
const ROOT_SVG_TAG = /<svg\b[^>]*>/;
const SIZE_ATTRIBUTE = /\s(?:width|height)=(["'])[^"']*\1/g;

/**
 * Gives the root element of an unencoded SVG data URI an explicit pixel size.
 *
 * CardMeister's card faces carry a viewBox but no width or height. Firefox gives such an
 * image a default 300 × 150 size, so `drawImage` letterboxed the card into a narrow strip and
 * stretched it to fill the texture; Chromium sizes it from the viewBox instead. An explicit
 * size makes every browser rasterise the whole card. Any other URI is returned unchanged.
 */
export function withSvgPixelSize(dataUri: string, width: number, height: number): string {
    if (!dataUri.startsWith(SVG_DATA_URI_PREFIX)) {
        return dataUri;
    }
    return dataUri.replace(ROOT_SVG_TAG, (tag) =>
        tag.replace(SIZE_ATTRIBUTE, "").replace(/^<svg/, `<svg width='${width}' height='${height}'`),
    );
}
