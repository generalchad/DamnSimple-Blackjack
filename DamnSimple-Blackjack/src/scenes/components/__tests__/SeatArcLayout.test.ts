import { Constants, RAIL_INNER_RADIUS, SPOT_ANGLE_STEP, SPOT_ARC_RADIUS, TABLE_ARC_CENTRE_Z } from "../../../Constants";
import {
    Footprint2D,
    LOCAL_SEAT_SLOT,
    NEIGHBOR_CARD_SCALE,
    SPLIT_INDICATOR_SCALE,
    SUPPORTED_SEAT_COUNTS,
    SeatCardPose,
    computeCardFootprint2D,
    computeSeatAnchor,
    computeSeatCardTransform,
    computeSplitIndicatorAnchor,
    computeSplitIndicatorBounds,
    footprintsOverlap,
    mapServerSeatToVisualSlot,
    rotateXZ,
    seatSlotAngleRadians,
} from "../SeatArcLayout";

const { CARD_Y_POS, CARD_WIDTH, CARD_HEIGHT, PLAYER_CARD_STACK_X_OFFSET, PLAYER_CARD_STACK_Y_OFFSET, PLAYER_HAND_Z } =
    Constants;

function cardPose(
    visualSlot: number,
    isLocalSeat: boolean,
    maxSeats: number,
    handCardCounts: readonly number[],
    activeHandIndex: number,
    handIndex: number,
    cardIndex: number,
): SeatCardPose {
    return computeSeatCardTransform({
        visualSlot,
        isLocalSeat,
        maxSeats,
        handCardCounts,
        activeHandIndex,
        handIndex,
        cardIndex,
    });
}

function posesForHand(
    visualSlot: number,
    isLocalSeat: boolean,
    maxSeats: number,
    handCardCounts: readonly number[],
    activeHandIndex: number,
    handIndex: number,
): SeatCardPose[] {
    return Array.from({ length: handCardCounts[handIndex] }, (_, cardIndex) =>
        cardPose(visualSlot, isLocalSeat, maxSeats, handCardCounts, activeHandIndex, handIndex, cardIndex),
    );
}

function handFootprints(
    visualSlot: number,
    isLocalSeat: boolean,
    maxSeats: number,
    handCardCounts: readonly number[],
    activeHandIndex: number,
): Footprint2D[] {
    return handCardCounts.flatMap((_, handIndex) =>
        posesForHand(visualSlot, isLocalSeat, maxSeats, handCardCounts, activeHandIndex, handIndex).map(
            computeCardFootprint2D,
        ),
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

    describe("mapServerSeatToVisualSlot", () => {
        it("keeps the local player at bottom centre, preserves clockwise order and is a bijection", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                for (let localSeatIndex = 0; localSeatIndex < maxSeats; localSeatIndex++) {
                    expect(mapServerSeatToVisualSlot(localSeatIndex, localSeatIndex, maxSeats)).toBe(LOCAL_SEAT_SLOT);

                    const slots = Array.from({ length: maxSeats }, (_, seat) =>
                        mapServerSeatToVisualSlot(seat, localSeatIndex, maxSeats),
                    );
                    expect(new Set(slots).size).toBe(maxSeats);
                    for (let slot = 0; slot < maxSeats; slot++) {
                        expect(slots).toContain(slot);
                    }

                    for (let k = 0; k < maxSeats; k++) {
                        const serverSeat = (localSeatIndex + k) % maxSeats;
                        expect(mapServerSeatToVisualSlot(serverSeat, localSeatIndex, maxSeats)).toBe(
                            (LOCAL_SEAT_SLOT + k) % maxSeats,
                        );
                    }
                }

                for (let seat = 0; seat < maxSeats; seat++) {
                    expect(mapServerSeatToVisualSlot(seat, null, maxSeats)).toBe(seat);
                }
            }
        });
    });

    describe("validation", () => {
        it("rejects unsupported seat counts", () => {
            expect(() => computeSeatAnchor(LOCAL_SEAT_SLOT, false, 5)).toThrow(RangeError);
            expect(() => computeSeatAnchor(LOCAL_SEAT_SLOT, false, 8)).toThrow(RangeError);
        });

        it("rejects invalid visual slots", () => {
            expect(() => computeSeatAnchor(-1, false, 7)).toThrow(RangeError);
            expect(() => computeSeatAnchor(7, false, 7)).toThrow(RangeError);
            expect(() => computeSeatAnchor(2.5, false, 7)).toThrow(RangeError);
        });

        it("rejects invalid hand card counts", () => {
            const base = {
                visualSlot: LOCAL_SEAT_SLOT,
                isLocalSeat: true,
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
                visualSlot: LOCAL_SEAT_SLOT,
                isLocalSeat: true,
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

        it("rejects a local seat away from the bottom-centre slot", () => {
            expect(() => computeSeatAnchor(2, true, 7)).toThrow(RangeError);
            expect(() =>
                computeSeatCardTransform({
                    visualSlot: 2,
                    isLocalSeat: true,
                    maxSeats: 7,
                    handCardCounts: [2],
                    activeHandIndex: 0,
                    handIndex: 0,
                    cardIndex: 0,
                }),
            ).toThrow(RangeError);
        });

        it("rejects invalid server and local seat indices", () => {
            expect(() => mapServerSeatToVisualSlot(7, 0, 7)).toThrow(RangeError);
            expect(() => mapServerSeatToVisualSlot(-1, 0, 7)).toThrow(RangeError);
            expect(() => mapServerSeatToVisualSlot(0, 7, 7)).toThrow(RangeError);
        });
    });

    describe("computeSeatAnchor", () => {
        it("places the local anchor on the painted centre spot", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                const angle = seatSlotAngleRadians(LOCAL_SEAT_SLOT);
                const spot = {
                    x: SPOT_ARC_RADIUS * Math.sin(angle),
                    z: TABLE_ARC_CENTRE_Z + SPOT_ARC_RADIUS * Math.cos(angle),
                };
                const anchor = computeSeatAnchor(LOCAL_SEAT_SLOT, true, maxSeats);
                expect(anchor.x).toBeCloseTo(0, 9);
                expect(anchor.z).toBeCloseTo(PLAYER_HAND_Z, 9);
                expect(anchor.x - spot.x).toBeCloseTo(0, 9);
                expect(anchor.z - spot.z).toBeCloseTo(0, 9);
                expect(anchor.yawRadians).toBe(0);
                expect(anchor.scale).toBe(1);
            }
        });

        it("turns a neighbour inward at the slot angle", () => {
            const angle = -3 * SPOT_ANGLE_STEP;
            const anchor = computeSeatAnchor(0, false, 7);
            expect(anchor.x).toBeCloseTo(SPOT_ARC_RADIUS * Math.sin(angle), 10);
            expect(anchor.z).toBeCloseTo(TABLE_ARC_CENTRE_Z + SPOT_ARC_RADIUS * Math.cos(angle), 10);
            expect(anchor.yawRadians).toBeCloseTo(angle, 10);
            expect(anchor.scale).toBe(NEIGHBOR_CARD_SCALE);
            expect(anchor.scale).toBe(0.55);
        });
    });

    describe("computeSeatCardTransform", () => {
        it("treats a lone local first card as part of a two-card hand", () => {
            const lone = cardPose(LOCAL_SEAT_SLOT, true, 7, [1], 0, 0, 0);
            const first = cardPose(LOCAL_SEAT_SLOT, true, 7, [2], 0, 0, 0);
            const second = cardPose(LOCAL_SEAT_SLOT, true, 7, [2], 0, 0, 1);

            expect(lone.x).toBeCloseTo(PLAYER_CARD_STACK_X_OFFSET / 2, 10);
            expect(lone.x).toBeCloseTo(first.x, 10);
            expect(first.x - second.x).toBeCloseTo(PLAYER_CARD_STACK_X_OFFSET, 10);
            expect(first.x).toBeGreaterThan(second.x);
            expect(second.y).toBeCloseTo(CARD_Y_POS + PLAYER_CARD_STACK_Y_OFFSET, 10);
        });

        it("caps fan widths for local and neighbour active hands", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                const localNine = posesForHand(LOCAL_SEAT_SLOT, true, maxSeats, [9], 0, 0);
                expect(fanWidth(localNine)).toBeCloseTo(1.6, 9);

                const localTwo = posesForHand(LOCAL_SEAT_SLOT, true, maxSeats, [2], 0, 0);
                expect(fanWidth(localTwo)).toBeCloseTo(CARD_WIDTH + PLAYER_CARD_STACK_X_OFFSET, 9);

                const neighbourNine = posesForHand(0, false, maxSeats, [9], 0, 0);
                expect(fanWidth(neighbourNine)).toBeCloseTo(1.09, 9);
            }
        });

        it("fans neighbour cards along the seat's local x axis at its yaw", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                for (let visualSlot = 0; visualSlot < maxSeats; visualSlot++) {
                    if (visualSlot === LOCAL_SEAT_SLOT) {
                        continue;
                    }
                    const anchor = computeSeatAnchor(visualSlot, false, maxSeats);
                    const poses = posesForHand(visualSlot, false, maxSeats, [4], 0, 0);
                    for (const pose of poses) {
                        expect(pose.yawRadians).toBeCloseTo(anchor.yawRadians, 12);
                        expect(pose.scale).toBe(NEIGHBOR_CARD_SCALE);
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

    describe("seat spacing", () => {
        it("keeps adjacent neighbour seats apart for single hands of every tested size", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                for (const cardCount of [3, 4, 6, 9]) {
                    const bySlot = new Map<number, Footprint2D[]>();
                    for (let visualSlot = 0; visualSlot < maxSeats; visualSlot++) {
                        if (visualSlot === LOCAL_SEAT_SLOT) {
                            continue;
                        }
                        bySlot.set(visualSlot, handFootprints(visualSlot, false, maxSeats, [cardCount], 0));
                    }
                    for (let visualSlot = 0; visualSlot < maxSeats - 1; visualSlot++) {
                        if (visualSlot === LOCAL_SEAT_SLOT || visualSlot + 1 === LOCAL_SEAT_SLOT) {
                            continue;
                        }
                        expect(anyOverlap(bySlot.get(visualSlot)!, bySlot.get(visualSlot + 1)!)).toBe(false);
                    }
                }
            }
        });

        it("keeps the local active hand clear of neighbours and inside the rail", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                for (const localCount of [2, 3, 4, 6, 9]) {
                    const local = handFootprints(LOCAL_SEAT_SLOT, true, maxSeats, [localCount], 0);
                    expect(insideRail(local)).toBe(true);
                    for (const neighbourSlot of [2, 4]) {
                        for (const neighbourCount of [3, 6]) {
                            const neighbour = handFootprints(neighbourSlot, false, maxSeats, [neighbourCount], 0);
                            expect(anyOverlap(local, neighbour)).toBe(false);
                        }
                    }
                }
            }
        });

        it("keeps local split hands clear of neighbours and inside the rail", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                const local = handFootprints(LOCAL_SEAT_SLOT, true, maxSeats, [3, 3, 3, 3], 1);
                expect(insideRail(local)).toBe(true);
                for (let visualSlot = 0; visualSlot < maxSeats; visualSlot++) {
                    if (visualSlot === LOCAL_SEAT_SLOT) {
                        continue;
                    }
                    for (const neighbourCounts of [[3], [3, 3, 3, 3]]) {
                        const neighbour = handFootprints(visualSlot, false, maxSeats, neighbourCounts, 0);
                        expect(anyOverlap(local, neighbour)).toBe(false);
                    }
                }
            }
        });

        it("keeps a split neighbour inside the rail and clear of adjacent split neighbours", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                const bySlot = new Map<number, Footprint2D[]>();
                for (let visualSlot = 0; visualSlot < maxSeats; visualSlot++) {
                    if (visualSlot === LOCAL_SEAT_SLOT) {
                        continue;
                    }
                    const footprints = handFootprints(visualSlot, false, maxSeats, [3, 3, 3, 3], 0);
                    expect(insideRail(footprints)).toBe(true);
                    bySlot.set(visualSlot, footprints);
                }
                for (let visualSlot = 0; visualSlot < maxSeats - 1; visualSlot++) {
                    if (visualSlot === LOCAL_SEAT_SLOT || visualSlot + 1 === LOCAL_SEAT_SLOT) {
                        continue;
                    }
                    expect(anyOverlap(bySlot.get(visualSlot)!, bySlot.get(visualSlot + 1)!)).toBe(false);
                }
            }
        });
    });

    describe("local waiting hands", () => {
        it("orders waiting hands right to left, centres the row and keeps them apart", () => {
            for (const maxSeats of SUPPORTED_SEAT_COUNTS) {
                const counts = [3, 3, 3, 3];
                const activeHandIndex = 1;
                const waitingHandIndices = [0, 2, 3];
                const centres = waitingHandIndices.map((handIndex) => {
                    const poses = posesForHand(LOCAL_SEAT_SLOT, true, maxSeats, counts, activeHandIndex, handIndex);
                    return (poses[0].x + poses[poses.length - 1].x) / 2;
                });

                expect(centres[0]).toBeGreaterThan(centres[1]);
                expect(centres[1]).toBeGreaterThan(centres[2]);
                expect((centres[0] + centres[centres.length - 1]) / 2).toBeCloseTo(0, 9);

                const footprintsByHand = waitingHandIndices.map((handIndex) =>
                    posesForHand(LOCAL_SEAT_SLOT, true, maxSeats, counts, activeHandIndex, handIndex).map(
                        computeCardFootprint2D,
                    ),
                );
                for (let a = 0; a < footprintsByHand.length; a++) {
                    for (let b = a + 1; b < footprintsByHand.length; b++) {
                        expect(anyOverlap(footprintsByHand[a], footprintsByHand[b])).toBe(false);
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
                const poses = posesForHand(0, false, maxSeats, counts, activeHandIndex, handIndex);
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
                const poses = posesForHand(0, false, maxSeats, counts, activeHandIndex, handIndex);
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
