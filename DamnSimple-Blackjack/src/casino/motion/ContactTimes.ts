// Read once, because Jest is slow to look up a global, and a shot needs these a million times.
const { abs, max, sqrt } = Math;
/** The time until something that does not happen. */
const NEVER = Infinity;

/**
 * Pieces that come together more slowly than this, in metres a second, count as lying against each other. Without it,
 * rounding would make resting pieces touch for ever.
 */
const SLOWEST_APPROACH = 1e-9;

/**
 * How long until a moving point is `reach` away from a still one, or Infinity if it never is.
 * @param x How far the moving point is from the still one.
 * @param speedX How fast it moves.
 */
export function timeToReach(x: number, z: number, speedX: number, speedZ: number, reach: number): number {
    return timeToClose(
        x * speedX + z * speedZ,
        x * x + z * z - reach * reach,
        speedX * speedX + speedZ * speedZ,
        reach,
    );
}

/** As `timeToReach`, for two balls that may be at different heights. */
export function timeToReachInAir(from: SpacePoint, speed: SpacePoint, reach: number): number {
    return timeToClose(
        from.x * speed.x + from.y * speed.y + from.z * speed.z,
        from.x * from.x + from.y * from.y + from.z * from.z - reach * reach,
        speed.x * speed.x + speed.y * speed.y + speed.z * speed.z,
        reach,
    );
}

export interface SpacePoint {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

function timeToClose(closing: number, gap: number, speedSquared: number, reach: number): number {
    if (closing >= -SLOWEST_APPROACH * reach) {
        return NEVER;
    }
    if (gap <= 0) {
        return 0;
    }
    const root = closing * closing - speedSquared * gap;
    // Dividing by the sum loses no digits when the two are almost touching.
    return root < 0 ? NEVER : gap / (sqrt(root) - closing);
}

/** As `timeToReach`, for a point that reacts as soon as it is inside, also if it was there from the start. */
export function timeToEnter(x: number, z: number, speedX: number, speedZ: number, reach: number): number {
    return x * x + z * z <= reach * reach ? 0 : timeToReach(x, z, speedX, speedZ, reach);
}

/** The straight part of a wall, with its ends left out. */
export interface WallFace {
    readonly fromX: number;
    readonly fromZ: number;
    /** The unit direction along it. */
    readonly alongX: number;
    readonly alongZ: number;
    readonly length: number;
}

/** How long until a moving point is `reach` away from the face, on whichever side it is, or Infinity. */
export function timeToFace(
    x: number,
    z: number,
    speedX: number,
    speedZ: number,
    { fromX, fromZ, alongX, alongZ, length }: WallFace,
    reach: number,
): number {
    const offX = x - fromX;
    const offZ = z - fromZ;
    const away = alongX * offZ - alongZ * offX;
    const speedAway = alongX * speedZ - alongZ * speedX;
    const closing = away < 0 ? speedAway : -speedAway;
    if (closing <= SLOWEST_APPROACH) {
        return NEVER;
    }
    const time = max(0, (abs(away) - reach) / closing);
    const along = offX * alongX + offZ * alongZ + (speedX * alongX + speedZ * alongZ) * time;
    return along >= 0 && along <= length ? time : NEVER;
}
