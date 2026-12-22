import { Constants, RAIL_INNER_RADIUS, SPOT_ANGLE_STEP, SPOT_ARC_RADIUS, TABLE_ARC_CENTRE_Z } from "../../../Constants";
import {
    Footprint2D,
    CENTRE_SEAT_SLOT,
    SEAT_CARD_SCALE,
    SPLIT_INDICATOR_SCALE,
    SUPPORTED_SEAT_COUNTS,
    SeatCardPose,
    computeCardFootprint2D,
    computeSeatAnchor,
    computeSeatCardTransform,
    computeSplitIndicatorAnchor,
    computeSplitIndicatorBounds,
    footprintsOverlap,
    CARD_LAYER_STEP,
    SEAT_FAN_STEP,
    SEAT_MAX_FAN_WIDTH,
    rotateXZ,
    seatSlotAngleRadians,
} from "../SeatArcLayout";

const { CARD_Y_POS, CARD_WIDTH, CARD_HEIGHT, PLAYER_HAND_Z } = Constants;

function cardPose(
    visualSlot: number,
    maxSeats: number,
    handCardCounts: readonly number[],
    activeHandIndex: number,
    handIndex: number,
    cardIndex: number,
): SeatCardPose {
    return computeSeatCardTransform({
        visualSlot,
        maxSeats,
        handCardCounts,
        activeHandIndex,
        handIndex,
        cardIndex,
    });
}

function posesForHand(
    visualSlot: number,
    maxSeats: number,
    handCardCounts: readonly number[],
    activeHandIndex: number,
    handIndex: number,
): SeatCardPose[] {
    return Array.from({ length: handCardCounts[handIndex] }, (_, cardIndex) =>
        cardPose(visualSlot, maxSeats, handCardCounts, activeHandIndex, handIndex, cardIndex),
    );
}

function handFootprints(
    visualSlot: number,
    maxSeats: number,
    handCardCounts: readonly number[],
    activeHandIndex: number,
): Footprint2D[] {
    return handCardCounts.flatMap((_, handIndex) =>
        posesForHand(visualSlot, maxSeats, handCardCounts, activeHandIndex, handIndex).map(computeCardFootprint2D),
    );
}

function anyOverlap(a: readonly Footprint2D[], b: readonly Footprint2D[]): boolean {
    return a.some((footprintA) => b.some((footprintB) => footprintsOverlap(footprintA, footprintB)));
}

function insideRail(footprints: readonly Footprint2D[]): boolean {
    return footprints.every((footprint) =>
        footprint.corners.every((corner) => Math.hypot(corner.x, corner.z - TABLE_ARC_CENTRE_Z) < RAIL_INNER_RADIUS),
    );
}

function fanWidth(poses: readonly SeatCardPose[]): number {
    const first = poses[0];
    const last = poses[poses.length - 1];
    const local = rotateXZ(first.x - last.x, first.z - last.z, -first.yawRadians);
    return local.x + CARD_WIDTH * first.scale;
}

describe("SeatArcLayout", () => {
    describe("rotateXZ", () => {
        it("rotates by PI / 2 with Babylon's positive-yaw convention and leaves zero yaw unchanged", () => {
            const turned = rotateXZ(1, 0, Math.PI / 2);
            expect(turned.x).toBeCloseTo(0, 12);
            expect(turned.z).toBeCloseTo(-1, 12);

            const unchanged = rotateXZ(1.25, -0.75, 0);
            expect(unchanged.x).toBeCloseTo(1.25, 12);
            expect(unchanged.z).toBeCloseTo(-0.75, 12);
        });
    });

    describe("validation", () => {
        it("rejects unsupported seat counts", () => {
            expect(() => computeSeatAnchor(CENTRE_SEAT_SLOT, 5)).toThrow(RangeError);
            expect(() => computeSeatAnchor(CENTRE_SEAT_SLOT, 8)).toThrow(RangeError);
        });

        it("rejects invalid visual slots", () => {
            expect(() => computeSeatAnchor(-1, 7)).toThrow(RangeError);
            expect(() => computeSeatAnchor(7, 7)).toThrow(RangeError);
            expect(() => computeSeatAnchor(2.5, 7)).toThrow(RangeError);
        });

        it("rejects invalid hand card counts", () => {
            const base = {
                visualSlot: CENTRE_SEAT_SLOT,
                maxSeats: 7,
                activeHandIndex: 0,
                handIndex: 0,
                cardIndex: 0,
            };
            expect(() => computeSeatCardTransform({ ...base, handCardCounts: [] })).toThrow(RangeError);
            expect(() => computeSeatCardTransform({ ...base, handCardCounts: [0] })).toThrow(RangeError);
        });

        it("rejects out-of-range hand and card indices", () => {
            const base = {
                visualSlot: CENTRE_SEAT_SLOT,
                maxSeats: 7,
                handCardCounts: [2],
                activeHandIndex: 0,
                handIndex: 0,
            };
            expect(() => computeSeatCardTransform({ ...base, cardIndex: 2 })).toThrow(RangeError);
            expect(() => computeSeatCardTransform({ ...base, cardIndex: -1 })).toThrow(RangeError);
            expect(() => computeSeatCardTransform({ ...base, cardIndex: 0, activeHandIndex: 1 })).toThrow(RangeError);
            expect(() => computeSeatCardTransform({ ...base, cardIndex: 0, handIndex: 1 })).toThrow(RangeError);
        });
    });

    describe("computeSeatAnchor", () => {
        it("places the centre anchor on the painted centre spot", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                const angle = seatSlotAngleRadians(CENTRE_SEAT_SLOT);
                const spot = {
                    x: SPOT_ARC_RADIUS * Math.sin(angle),
                    z: TABLE_ARC_CENTRE_Z + SPOT_ARC_RADIUS * Math.cos(angle),
                };
                const anchor = computeSeatAnchor(CENTRE_SEAT_SLOT, maxSeats);
                expect(anchor.x).toBeCloseTo(0, 9);
                expect(anchor.z).toBeCloseTo(PLAYER_HAND_Z, 9);
                expect(anchor.x - spot.x).toBeCloseTo(0, 9);
                expect(anchor.z - spot.z).toBeCloseTo(0, 9);
                expect(anchor.yawRadians).toBe(0);
                expect(anchor.scale).toBe(SEAT_CARD_SCALE);
            }
        });

        it("turns a neighbour inward at the slot angle", () => {
            const angle = -3 * SPOT_ANGLE_STEP;
            const anchor = computeSeatAnchor(0, 7);
            expect(anchor.x).toBeCloseTo(SPOT_ARC_RADIUS * Math.sin(angle), 10);
            expect(anchor.z).toBeCloseTo(TABLE_ARC_CENTRE_Z + SPOT_ARC_RADIUS * Math.cos(angle), 10);
            expect(anchor.yawRadians).toBeCloseTo(angle, 10);
            expect(anchor.scale).toBe(SEAT_CARD_SCALE);
        });
    });

    describe("computeSeatCardTransform", () => {
        it("treats a lone first card as part of a two-card hand", () => {
            const lone = cardPose(CENTRE_SEAT_SLOT, 7, [1], 0, 0, 0);
            const first = cardPose(CENTRE_SEAT_SLOT, 7, [2], 0, 0, 0);
            const second = cardPose(CENTRE_SEAT_SLOT, 7, [2], 0, 0, 1);

            expect(lone.x).toBeCloseTo(SEAT_FAN_STEP / 2, 10);
            expect(lone.x).toBeCloseTo(first.x, 10);
            expect(first.x - second.x).toBeCloseTo(SEAT_FAN_STEP, 10);
            expect(first.x).toBeGreaterThan(second.x);
            expect(second.y).toBeCloseTo(CARD_Y_POS + CARD_LAYER_STEP * SEAT_CARD_SCALE, 10);
        });

        it("caps fan widths for long hands", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                expect(fanWidth(posesForHand(0, maxSeats, [9], 0, 0))).toBeCloseTo(SEAT_MAX_FAN_WIDTH, 9);
                expect(fanWidth(posesForHand(0, maxSeats, [2], 0, 0))).toBeCloseTo(
                    CARD_WIDTH * SEAT_CARD_SCALE + SEAT_FAN_STEP,
                    9,
                );
            }
        });

        it("fans cards along the seat's local x axis at its yaw", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                for (let visualSlot = 0; visualSlot < maxSeats; visualSlot++) {
                    const anchor = computeSeatAnchor(visualSlot, maxSeats);
                    const poses = posesForHand(visualSlot, maxSeats, [4], 0, 0);
                    for (const pose of poses) {
                        expect(pose.yawRadians).toBeCloseTo(anchor.yawRadians, 12);
                        expect(pose.scale).toBe(SEAT_CARD_SCALE);
                    }
                    for (let index = 0; index < poses.length - 1; index++) {
                        const local = rotateXZ(
                            poses[index].x - poses[index + 1].x,
                            poses[index].z - poses[index + 1].z,
                            -anchor.yawRadians,
                        );
                        expect(local.z).toBeCloseTo(0, 10);
                        expect(local.x).toBeGreaterThan(0);
                    }
                }
            }
        });
    });

    describe.each(SUPPORTED_SEAT_COUNTS)("seat spacing for %i seats", (maxSeats) => {
        it("keeps long hands, split piles and their tap targets inside the rail and apart", () => {
            for (const counts of [[2], [3], [4], [6], [9], [9, 9, 9, 9]]) {
                for (let active = 0; active < counts.length; active++) {
                    let previous: Footprint2D[] = [];
                    for (let slot = 0; slot < maxSeats; slot++) {
                        const cards = handFootprints(slot, maxSeats, counts, active);
                        const bounds = computeSplitIndicatorBounds(slot, maxSeats, counts, active);
                        if (bounds) {
                            const main = posesForHand(slot, maxSeats, counts, active, active).map(
                                computeCardFootprint2D,
                            );
                            expect(anyOverlap(main, [bounds])).toBe(false);
                            cards.push(bounds);
                        }
                        expect(insideRail(cards)).toBe(true);
                        expect(anyOverlap(previous, cards)).toBe(false);
                        previous = cards;
                    }
                }
            }
        });
    });

    describe("split indicators", () => {
        it("stacks later waiting hands higher and bounds every indicator card", () => {
            const maxSeats = 7;
            const counts = [3, 4, 2, 3];
            const activeHandIndex = 1;
            const waitingHandIndices = [0, 2, 3];

            let previousMaxY = -Infinity;
            for (const handIndex of waitingHandIndices) {
                const poses = posesForHand(0, maxSeats, counts, activeHandIndex, handIndex);
                for (const pose of poses) {
                    expect(pose.scale).toBe(SPLIT_INDICATOR_SCALE);
                }
                const minY = Math.min(...poses.map((pose) => pose.y));
                const maxY = Math.max(...poses.map((pose) => pose.y));
                expect(minY).toBeGreaterThan(previousMaxY);
                previousMaxY = maxY;
            }

            expect(computeSplitIndicatorBounds(0, maxSeats, [3], 0)).toBeNull();

            const bounds = computeSplitIndicatorBounds(0, maxSeats, counts, activeHandIndex);
            expect(bounds).not.toBeNull();
            const anchor = computeSplitIndicatorAnchor(0, maxSeats);
            const boundsLocal = bounds!.corners.map((corner) =>
                rotateXZ(corner.x - anchor.x, corner.z - anchor.z, -anchor.yawRadians),
            );
            const minX = Math.min(...boundsLocal.map((corner) => corner.x));
            const maxX = Math.max(...boundsLocal.map((corner) => corner.x));
            const minZ = Math.min(...boundsLocal.map((corner) => corner.z));
            const maxZ = Math.max(...boundsLocal.map((corner) => corner.z));

            for (const handIndex of waitingHandIndices) {
                const poses = posesForHand(0, maxSeats, counts, activeHandIndex, handIndex);
                for (const pose of poses) {
                    const footprint = computeCardFootprint2D(pose);
                    for (const corner of footprint.corners) {
                        const local = rotateXZ(corner.x - anchor.x, corner.z - anchor.z, -anchor.yawRadians);
                        expect(local.x).toBeGreaterThanOrEqual(minX - 1e-9);
                        expect(local.x).toBeLessThanOrEqual(maxX + 1e-9);
                        expect(local.z).toBeGreaterThanOrEqual(minZ - 1e-9);
                        expect(local.z).toBeLessThanOrEqual(maxZ + 1e-9);
                    }
                }
            }
        });
    });

    describe("footprintsOverlap", () => {
        const poseAt = (x: number, z: number, yawRadians = 0, scale = 1): SeatCardPose => ({
            x,
            y: 0,
            z,
            yawRadians,
            scale,
        });

        it("reports identical rectangles as overlapping", () => {
            const footprint = computeCardFootprint2D(poseAt(0, 0));
            expect(footprintsOverlap(footprint, footprint)).toBe(true);
            expect(footprintsOverlap(footprint, computeCardFootprint2D(poseAt(0.1, 0)))).toBe(true);
        });

        it("does not report rectangles touching along an edge as overlapping", () => {
            const a = computeCardFootprint2D(poseAt(0, 0));
            const beside = computeCardFootprint2D(poseAt(CARD_WIDTH, 0));
            const above = computeCardFootprint2D(poseAt(0, CARD_HEIGHT));
            expect(footprintsOverlap(a, beside)).toBe(false);
            expect(footprintsOverlap(a, above)).toBe(false);
        });

        it("detects a rotated corner poking into another rectangle", () => {
            const upright = computeCardFootprint2D(poseAt(0, 0));
            const rotatedReachX = (CARD_WIDTH / 2) * Math.cos(Math.PI / 4) + (CARD_HEIGHT / 2) * Math.sin(Math.PI / 4);
            const poking = computeCardFootprint2D(poseAt(CARD_WIDTH / 2 + rotatedReachX - 0.1, 0, Math.PI / 4));
            expect(footprintsOverlap(upright, poking)).toBe(true);
        });

        it("does not report diagonally separated rotated rectangles as overlapping", () => {
            const a = computeCardFootprint2D(poseAt(0, 0, Math.PI / 4));
            const b = computeCardFootprint2D(poseAt(1.2, 1.2, Math.PI / 4));

            const boundsOf = (footprint: Footprint2D) => ({
                minX: Math.min(...footprint.corners.map((corner) => corner.x)),
                maxX: Math.max(...footprint.corners.map((corner) => corner.x)),
                minZ: Math.min(...footprint.corners.map((corner) => corner.z)),
                maxZ: Math.max(...footprint.corners.map((corner) => corner.z)),
            });
            const boundsA = boundsOf(a);
            const boundsB = boundsOf(b);
            expect(boundsA.maxX).toBeGreaterThan(boundsB.minX);
            expect(boundsA.maxZ).toBeGreaterThan(boundsB.minZ);
            expect(footprintsOverlap(a, b)).toBe(false);
        });
    });
});
