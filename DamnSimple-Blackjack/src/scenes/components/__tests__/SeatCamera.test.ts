import { Constants, RAIL_OUTER_RADIUS, TABLE_ARC_CENTRE_Z } from "../../../Constants";
import {
    computeSeatAnchor,
    computeCardFootprint2D,
    rotateXZ,
    SEAT_MAX_FAN_WIDTH,
    SUPPORTED_SEAT_COUNTS,
} from "../SeatArcLayout";
import { seatCamera } from "../SeatCamera";

describe.each(SUPPORTED_SEAT_COUNTS)("camera at a %i-seat table", (maxSeats) => {
    const seats = Array.from({ length: maxSeats }, (_, index) => index);
    it("looks down the viewer's own radius from outside the rail", () => {
        const eyes = seats.map((index) => {
            const { eye, target } = seatCamera(index, 16 / 9);
            const anchor = computeSeatAnchor(index, maxSeats);
            const fromCentre = rotateXZ(eye.x, eye.z - TABLE_ARC_CENTRE_Z, -anchor.yawRadians);
            const toDealer = rotateXZ(target.x - anchor.x, target.z - anchor.z, -anchor.yawRadians);
            expect(eye.y).toBeGreaterThan(0);
            expect(fromCentre.x).toBeCloseTo(0);
            expect(fromCentre.z).toBeGreaterThan(RAIL_OUTER_RADIUS);
            expect(toDealer.x).toBeCloseTo(0);
            expect(toDealer.z).toBeLessThan(0);
            return eye.x;
        });
        expect(new Set(eyes).size).toBe(maxSeats);
    });

    it.each([4 / 3, 16 / 9, 844 / 390])("frames the dealer and all hands at aspect %f", (aspect) => {
        const corners = seats.flatMap((index) => {
            const anchor = computeSeatAnchor(index, maxSeats);
            const reach = (SEAT_MAX_FAN_WIDTH - anchor.scale * Constants.CARD_WIDTH) / 2;
            return [-reach, reach].flatMap((side) => {
                const offset = rotateXZ(side, 0, anchor.yawRadians);
                return computeCardFootprint2D({
                    ...anchor,
                    x: anchor.x + offset.x,
                    z: anchor.z + offset.z,
                    y: Constants.CARD_Y_POS,
                }).corners;
            });
        });
        for (const viewer of seats) {
            const { eye, target, fov, offsetX, offsetY } = seatCamera(viewer, aspect);
            // Project independently using the camera's right, up and forward axes.
            const yaw = Math.atan2(eye.x - target.x, eye.z - target.z);
            const pitch = Math.atan2(eye.y, Math.hypot(target.x - eye.x, target.z - eye.z));
            const cos = Math.cos(pitch);
            const sin = Math.sin(pitch);
            const height = eye.y - Constants.CARD_Y_POS;
            const limits = [
                ...corners,
                ...[-3, 3].flatMap((x) =>
                    [-1, 1].map((side) => ({ x, z: Constants.DEALER_HAND_Z + (side * Constants.CARD_HEIGHT) / 2 })),
                ),
            ];
            const screen = limits.map(({ x, z }) => {
                const delta = rotateXZ(eye.x - x, eye.z - z, -yaw);
                const halfHeight = (delta.z * cos + height * sin) * Math.tan(fov / 2);
                return {
                    x: (1 + offsetX + delta.x / (aspect * halfHeight)) / 2,
                    y: (1 - offsetY + (height * cos - delta.z * sin) / halfHeight) / 2,
                };
            });
            expect(Math.min(...screen.map((p) => p.x))).toBeGreaterThan(0);
            expect(Math.max(...screen.map((p) => p.x))).toBeLessThan(0.78);
            expect(Math.min(...screen.map((p) => p.y))).toBeGreaterThan(0.12);
            expect(Math.max(...screen.map((p) => p.y))).toBeLessThan(0.86);
        }
    });
});
