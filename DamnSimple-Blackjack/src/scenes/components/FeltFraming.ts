/** The part of a felt that must stay on the screen, with room above it for the panels at the top. */
export interface FeltBounds {
    readonly far: number;
    readonly near: number;
    readonly width: number;
}

export interface FeltFrame {
    readonly fieldOfView: number;
    readonly z: number;
}

/** How far above the felt the player's eyes are. Much higher, and they would be above the casino's ceiling. */
export const EYE_HEIGHT = 14.5;

/**
 * Where to look straight down from and how wide, so that the felt fills the screen above the buttons.
 * @param coveredShare How much of the screen's height the buttons cover, from the bottom.
 */
export function frameFelt({ far, near, width }: FeltBounds, aspect: number, coveredShare: number): FeltFrame {
    const seenDepth = Math.max((near - far) / (1 - coveredShare), width / aspect);
    return {
        fieldOfView: 2 * Math.atan(seenDepth / 2 / EYE_HEIGHT),
        z: (near + far) / 2 + (coveredShare / 2) * seenDepth,
    };
}
