import { Constants, SPOT_ANGLE_STEP, SPOT_ARC_RADIUS, TABLE_ARC_CENTRE_Z } from "../../Constants";

/** +X is left from the centre seat, -Z points toward the dealer and +Y is up. */
export const CENTRE_SEAT_SLOT = 3;
/** Seat counts the arc layout supports. */
export const SUPPORTED_SEAT_COUNTS: readonly number[] = [6, 7];
/** All viewers see the same cards. The camera supplies the difference in apparent size. */
export const SEAT_CARD_SCALE = 0.62;
export const SEAT_FAN_STEP = 0.21;
export const SEAT_MAX_FAN_WIDTH = 1.18;
/** Keep long hands close to the felt when viewed from an angle. */
export const CARD_LAYER_STEP = Constants.CARD_DEPTH + 0.002;
/** Scale of a seat's split indicator cards. */
export const SPLIT_INDICATOR_SCALE = 0.3;
/** How far a split indicator sits inward from its seat's spot radius. */
export const SPLIT_INDICATOR_INSET = 1.25;
/** Spacing between waiting hands in a seat's split indicator pile. */
export const SPLIT_INDICATOR_HAND_STEP = 0.12;
/** Spacing between cards within one hand of a split indicator pile. */
export const SPLIT_INDICATOR_CARD_STEP = 0.03;
/** Padding around a split indicator pile for its tap target. */
export const SPLIT_INDICATOR_TAP_PADDING = 0.08;

const SEPARATION_TOLERANCE = 1e-9;

export interface Point2D {
    x: number;
    z: number;
}

/** Where a seat's active hand is centred and how it is turned and scaled. */
export interface SeatAnchor {
    x: number;
    z: number;
    yawRadians: number;
    scale: number;
}

/** One card's resting pose. Plain numbers so the renderer builds its own Babylon types. */
export interface SeatCardPose {
    x: number;
    y: number;
    z: number;
    yawRadians: number;
    scale: number;
}

/** A card's or a tap target's outline on the felt, corners in order around the rectangle. */
export interface Footprint2D {
    corners: readonly [Point2D, Point2D, Point2D, Point2D];
}

export interface SeatCardParams {
    visualSlot: number;
    maxSeats: number;
    /** Cards in each of the seat's hands, in hand order. Every entry is at least 1. */
    handCardCounts: readonly number[];
    /** The hand shown large on the seat's spot; the others are waiting hands. */
    activeHandIndex: number;
    handIndex: number;
    cardIndex: number;
}

function assertMaxSeats(maxSeats: number): void {
    if (!SUPPORTED_SEAT_COUNTS.includes(maxSeats)) {
        throw new RangeError(`maxSeats must be one of ${SUPPORTED_SEAT_COUNTS.join(", ")}; got ${maxSeats}`);
    }
}

function assertIntegerInRange(value: number, min: number, maxExclusive: number, name: string): void {
    if (!Number.isInteger(value) || value < min || value >= maxExclusive) {
        throw new RangeError(`${name} must be an integer in [${min}, ${maxExclusive}); got ${value}`);
    }
}

function assertVisualSlot(visualSlot: number, maxSeats: number): void {
    assertIntegerInRange(visualSlot, 0, maxSeats, "visualSlot");
}

function assertHandCardCounts(handCardCounts: readonly number[]): void {
    if (handCardCounts.length === 0) {
        throw new RangeError("handCardCounts must contain at least one hand");
    }
    handCardCounts.forEach((count, index) => {
        if (!Number.isInteger(count) || count < 1) {
            throw new RangeError(`handCardCounts[${index}] must be an integer >= 1; got ${count}`);
        }
    });
}

function assertHandIndex(index: number, handCardCounts: readonly number[], name: string): void {
    if (!Number.isInteger(index) || index < 0 || index >= handCardCounts.length) {
        throw new RangeError(`${name} must be an integer in [0, ${handCardCounts.length}); got ${index}`);
    }
}

function assertCardIndex(cardIndex: number, cardCount: number): void {
    if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= cardCount) {
        throw new RangeError(`cardIndex must be an integer in [0, ${cardCount}); got ${cardIndex}`);
    }
}

function spotAtAngle(angle: number, radius: number): Point2D {
    return {
        x: radius * Math.sin(angle),
        z: TABLE_ARC_CENTRE_Z + radius * Math.cos(angle),
    };
}

function toWorld(anchor: Point2D, yawRadians: number, localX: number, localZ: number): Point2D {
    const rotated = rotateXZ(localX, localZ, yawRadians);
    return { x: anchor.x + rotated.x, z: anchor.z + rotated.z };
}

function waitingOrderOf(handIndex: number, activeHandIndex: number): number {
    return handIndex < activeHandIndex ? handIndex : handIndex - 1;
}

function projectFootprint(footprint: Footprint2D, axis: Point2D): { min: number; max: number } {
    let min = Infinity;
    let max = -Infinity;
    for (const corner of footprint.corners) {
        const projection = corner.x * axis.x + corner.z * axis.z;
        min = Math.min(min, projection);
        max = Math.max(max, projection);
    }
    return { min, max };
}

/** Rotates a local XZ offset by Babylon's positive-yaw rotation about +Y. */
export function rotateXZ(x: number, z: number, yawRadians: number): Point2D {
    const cos = Math.cos(yawRadians);
    const sin = Math.sin(yawRadians);
    return {
        x: x * cos + z * sin,
        z: -x * sin + z * cos,
    };
}

/** Angle around the table arc for a visual slot, measured from the bottom-centre spot. */
export function seatSlotAngleRadians(visualSlot: number): number {
    if (!Number.isInteger(visualSlot) || visualSlot < 0) {
        throw new RangeError(`visualSlot must be an integer >= 0; got ${visualSlot}`);
    }
    return (visualSlot - CENTRE_SEAT_SLOT) * SPOT_ANGLE_STEP;
}

/** Where a seat's active hand is anchored on the arc. */
export function computeSeatAnchor(visualSlot: number, maxSeats: number): SeatAnchor {
    assertMaxSeats(maxSeats);
    assertVisualSlot(visualSlot, maxSeats);
    const angle = seatSlotAngleRadians(visualSlot);
    const spot = spotAtAngle(angle, SPOT_ARC_RADIUS);
    return { x: spot.x, z: spot.z, yawRadians: angle, scale: SEAT_CARD_SCALE };
}

/** Where a seat's split indicator pile is anchored. */
export function computeSplitIndicatorAnchor(visualSlot: number, maxSeats: number): SeatAnchor {
    assertMaxSeats(maxSeats);
    assertVisualSlot(visualSlot, maxSeats);
    const angle = seatSlotAngleRadians(visualSlot);
    const spot = spotAtAngle(angle, SPOT_ARC_RADIUS - SPLIT_INDICATOR_INSET);
    return { x: spot.x, z: spot.z, yawRadians: angle, scale: SPLIT_INDICATOR_SCALE };
}

/** Resting pose of one card at a seat, including a waiting split hand. */
export function computeSeatCardTransform(params: SeatCardParams): SeatCardPose {
    const { visualSlot, maxSeats, handCardCounts, activeHandIndex, handIndex, cardIndex } = params;
    assertMaxSeats(maxSeats);
    assertVisualSlot(visualSlot, maxSeats);
    assertHandCardCounts(handCardCounts);
    assertHandIndex(activeHandIndex, handCardCounts, "activeHandIndex");
    assertHandIndex(handIndex, handCardCounts, "handIndex");
    assertCardIndex(cardIndex, handCardCounts[handIndex]);

    if (handIndex === activeHandIndex) {
        const anchor = computeSeatAnchor(visualSlot, maxSeats);
        // Reserve the second card's space so the first deal doesn't slide sideways.
        const gaps = Math.max(1, handCardCounts[handIndex] - 1);
        const step = Math.min(SEAT_FAN_STEP, (SEAT_MAX_FAN_WIDTH - Constants.CARD_WIDTH * anchor.scale) / gaps);
        const position = toWorld(anchor, anchor.yawRadians, (gaps / 2 - cardIndex) * step, 0);
        return {
            ...position,
            y: Constants.CARD_Y_POS + cardIndex * CARD_LAYER_STEP * anchor.scale,
            yawRadians: anchor.yawRadians,
            scale: anchor.scale,
        };
    }

    const anchor = computeSplitIndicatorAnchor(visualSlot, maxSeats);
    const waitingCounts = handCardCounts.filter((_, index) => index !== activeHandIndex);
    const waitingOrder = waitingOrderOf(handIndex, activeHandIndex);
    const handLocalX = ((waitingCounts.length - 1) / 2 - waitingOrder) * SPLIT_INDICATOR_HAND_STEP;
    const gaps = handCardCounts[handIndex] - 1;
    const step = Math.min(SPLIT_INDICATOR_CARD_STEP, 0.2 / Math.max(1, gaps));
    const cardLocalX = handLocalX + (gaps / 2 - cardIndex) * step;
    const position = toWorld(anchor, anchor.yawRadians, cardLocalX, 0);
    const cardsBefore = waitingCounts.slice(0, waitingOrder).reduce((sum, count) => sum + count, 0);
    return {
        x: position.x,
        y: Constants.CARD_Y_POS + (cardsBefore + cardIndex) * CARD_LAYER_STEP * anchor.scale,
        z: position.z,
        yawRadians: anchor.yawRadians,
        scale: anchor.scale,
    };
}

/** Padded world-space tapping rectangle around a seat's split indicator pile, or null without splits. */
export function computeSplitIndicatorBounds(
    visualSlot: number,
    maxSeats: number,
    handCardCounts: readonly number[],
    activeHandIndex: number,
): Footprint2D | null {
    const anchor = computeSplitIndicatorAnchor(visualSlot, maxSeats);
    assertHandCardCounts(handCardCounts);
    assertHandIndex(activeHandIndex, handCardCounts, "activeHandIndex");
    if (handCardCounts.length === 1) {
        return null;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let handIndex = 0; handIndex < handCardCounts.length; handIndex++) {
        if (handIndex === activeHandIndex) {
            continue;
        }
        for (let cardIndex = 0; cardIndex < handCardCounts[handIndex]; cardIndex++) {
            const pose = computeSeatCardTransform({
                visualSlot,
                maxSeats,
                handCardCounts,
                activeHandIndex,
                handIndex,
                cardIndex,
            });
            const footprint = computeCardFootprint2D(pose);
            for (const corner of footprint.corners) {
                const local = rotateXZ(corner.x - anchor.x, corner.z - anchor.z, -anchor.yawRadians);
                minX = Math.min(minX, local.x);
                maxX = Math.max(maxX, local.x);
                minZ = Math.min(minZ, local.z);
                maxZ = Math.max(maxZ, local.z);
            }
        }
    }

    const paddedMinX = minX - SPLIT_INDICATOR_TAP_PADDING;
    const paddedMaxX = maxX + SPLIT_INDICATOR_TAP_PADDING;
    const paddedMinZ = minZ - SPLIT_INDICATOR_TAP_PADDING;
    const paddedMaxZ = maxZ + SPLIT_INDICATOR_TAP_PADDING;
    return {
        corners: [
            toWorld(anchor, anchor.yawRadians, paddedMinX, paddedMinZ),
            toWorld(anchor, anchor.yawRadians, paddedMaxX, paddedMinZ),
            toWorld(anchor, anchor.yawRadians, paddedMaxX, paddedMaxZ),
            toWorld(anchor, anchor.yawRadians, paddedMinX, paddedMaxZ),
        ],
    };
}

/** Outline of a card on the felt at its resting pose. */
export function computeCardFootprint2D(pose: SeatCardPose): Footprint2D {
    const halfWidth = (Constants.CARD_WIDTH * pose.scale) / 2;
    const halfHeight = (Constants.CARD_HEIGHT * pose.scale) / 2;
    const at = (localX: number, localZ: number): Point2D => toWorld(pose, pose.yawRadians, localX, localZ);
    return {
        corners: [
            at(-halfWidth, -halfHeight),
            at(halfWidth, -halfHeight),
            at(halfWidth, halfHeight),
            at(-halfWidth, halfHeight),
        ],
    };
}

/** True when two card or tap footprints share interior space; touching edges do not count. */
export function footprintsOverlap(a: Footprint2D, b: Footprint2D): boolean {
    const axes: Point2D[] = [];
    for (const footprint of [a, b]) {
        for (let index = 0; index < footprint.corners.length; index++) {
            const start = footprint.corners[index];
            const end = footprint.corners[(index + 1) % footprint.corners.length];
            const edgeX = end.x - start.x;
            const edgeZ = end.z - start.z;
            const length = Math.hypot(edgeX, edgeZ);
            if (length > 0) {
                axes.push({ x: -edgeZ / length, z: edgeX / length });
            }
        }
    }
    for (const axis of axes) {
        const projectionA = projectFootprint(a, axis);
        const projectionB = projectFootprint(b, axis);
        if (
            projectionA.max <= projectionB.min + SEPARATION_TOLERANCE ||
            projectionB.max <= projectionA.min + SEPARATION_TOLERANCE
        ) {
            return false;
        }
    }
    return true;
}
