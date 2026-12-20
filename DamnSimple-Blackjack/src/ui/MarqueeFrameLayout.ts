import { Point, WELCOME_SIGN, perimeter, spaceEvenly } from "./WelcomeSignLayout";

/** The bulb border round a modal dialog: the welcome sign's marquee on a rounded rectangle. */
export const MARQUEE_FRAME = {
    bandWidth: 22,
    cornerRadius: 28,
    bulb: {
        /** The gap the marquee aims for between bulb centres; the count rounds to fill the border. */
        spacing: 22,
        radius: 5,
    },
} as const;

const CORNER_SEGMENTS = 16;

/**
 * Bulbs along the middle of the border, clockwise from the top-left. A box too small to hold
 * the border gets none: a control has no size until its first layout.
 */
export function frameBulbCenters(width: number, height: number): Point[] {
    const { bandWidth, cornerRadius, bulb } = MARQUEE_FRAME;
    if (Math.min(width, height) <= 2 * cornerRadius) {
        return [];
    }
    const { phases } = WELCOME_SIGN.marquee;
    const inset = bandWidth / 2;
    const track = roundedRectPolygon(inset, width - inset, height - inset, cornerRadius - inset);
    // Whole sets of phases keep the chase from stuttering where the loop closes.
    const sets = Math.max(1, Math.round(perimeter(track) / bulb.spacing / phases));
    return spaceEvenly(track, sets * phases);
}

/** A rounded rectangle from `(min, min)` to `(right, bottom)` as a closed clockwise polygon. */
function roundedRectPolygon(min: number, right: number, bottom: number, radius: number): Point[] {
    const corners = [
        { x: min + radius, y: min + radius, from: Math.PI },
        { x: right - radius, y: min + radius, from: 1.5 * Math.PI },
        { x: right - radius, y: bottom - radius, from: 0 },
        { x: min + radius, y: bottom - radius, from: 0.5 * Math.PI },
    ];
    return corners.flatMap(({ x, y, from }) =>
        Array.from({ length: CORNER_SEGMENTS + 1 }, (_, i) => {
            const angle = from + (i / CORNER_SEGMENTS) * (Math.PI / 2);
            return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius };
        }),
    );
}
