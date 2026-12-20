import {
    INSURANCE_BAND_INNER_RADIUS,
    PAYOUT_ARC_RADIUS,
    TABLE_ARC_CENTRE_Z,
    TABLE_STATUS_HALF_ANGLE,
    TABLE_STATUS_INNER_RADIUS,
    TABLE_STATUS_OUTER_RADIUS,
    TABLE_STATUS_TEXT_RADIUS,
    TABLE_STATUS_Y,
} from "../../../Constants";
import { TABLE_STATUS_TEXT_V, arcUvToWorld, buildStatusArcGeometry } from "../TableStatusArc";

describe("TableStatusArc", () => {
    it("places the status ribbon strictly between the payout arc and the insurance band", () => {
        expect(TABLE_STATUS_INNER_RADIUS).toBeGreaterThan(PAYOUT_ARC_RADIUS);
        expect(TABLE_STATUS_OUTER_RADIUS).toBeLessThan(INSURANCE_BAND_INNER_RADIUS);
        expect(TABLE_STATUS_TEXT_RADIUS).toBeGreaterThan(TABLE_STATUS_INNER_RADIUS);
        expect(TABLE_STATUS_TEXT_RADIUS).toBeLessThan(TABLE_STATUS_OUTER_RADIUS);
        expect(TABLE_STATUS_TEXT_V).toBeGreaterThan(0);
        expect(TABLE_STATUS_TEXT_V).toBeLessThan(1);
    });

    it("builds valid vertex, UV, and index buffers with mirrored U and camera-facing winding", () => {
        const segments = 16;
        const geo = buildStatusArcGeometry(
            TABLE_STATUS_INNER_RADIUS,
            TABLE_STATUS_OUTER_RADIUS,
            TABLE_STATUS_Y,
            TABLE_STATUS_HALF_ANGLE,
            segments,
        );

        const vertexCount = (segments + 1) * 2;
        expect(geo.positions).toHaveLength(vertexCount * 3);
        expect(geo.uvs).toHaveLength(vertexCount * 2);
        expect(geo.indices).toHaveLength(segments * 6);

        for (const index of geo.indices) {
            expect(index).toBeGreaterThanOrEqual(0);
            expect(index).toBeLessThan(vertexCount);
        }

        // First pair is at -halfAngle (-X, screen-right -> u = 1).
        expect(geo.positions[0]).toBeLessThan(0);
        expect(geo.uvs[0]).toBeCloseTo(1);
        expect(geo.uvs[1]).toBeCloseTo(0);
        expect(geo.uvs[2]).toBeCloseTo(1);
        expect(geo.uvs[3]).toBeCloseTo(1);

        // Last pair is at +halfAngle (+X, screen-left -> u = 0).
        const lastInnerPos = (vertexCount - 2) * 3;
        const lastInnerUv = (vertexCount - 2) * 2;
        expect(geo.positions[lastInnerPos]).toBeGreaterThan(0);
        expect(geo.uvs[lastInnerUv]).toBeCloseTo(0);
        expect(geo.uvs[lastInnerUv + 1]).toBeCloseTo(0);

        // Every vertex sits at TABLE_STATUS_Y and within the radial band.
        for (let i = 0; i < vertexCount; i++) {
            const x = geo.positions[i * 3];
            const y = geo.positions[i * 3 + 1];
            const z = geo.positions[i * 3 + 2];
            const radius = Math.hypot(x, z - TABLE_ARC_CENTRE_Z);
            expect(y).toBeCloseTo(TABLE_STATUS_Y);
            expect(radius).toBeGreaterThanOrEqual(TABLE_STATUS_INNER_RADIUS - 1e-6);
            expect(radius).toBeLessThanOrEqual(TABLE_STATUS_OUTER_RADIUS + 1e-6);
        }
    });

    it("maps canvas UV coordinates to expected 3D world positions", () => {
        const left = arcUvToWorld(0, 0.5, 0.06);
        const center = arcUvToWorld(0.5, 0.5, 0.06);
        const right = arcUvToWorld(1, 0.5, 0.06);
        const inner = arcUvToWorld(0.5, 0, 0);
        const outer = arcUvToWorld(0.5, 1, 0);

        // Top-down camera maps +X to screen-left (u = 0).
        expect(left.x).toBeGreaterThan(0);
        expect(right.x).toBeLessThan(0);
        expect(left.x).toBeCloseTo(-right.x);
        expect(center.x).toBeCloseTo(0);
        expect(center.y).toBeCloseTo(0.06);
        expect(inner.z).toBeCloseTo(TABLE_ARC_CENTRE_Z + TABLE_STATUS_INNER_RADIUS);
        expect(outer.z).toBeCloseTo(TABLE_ARC_CENTRE_Z + TABLE_STATUS_OUTER_RADIUS);
    });
});
