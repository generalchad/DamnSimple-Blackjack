import {
    TABLE_ARC_CENTRE_Z,
    TABLE_STATUS_HALF_ANGLE,
    TABLE_STATUS_INNER_RADIUS,
    TABLE_STATUS_OUTER_RADIUS,
    TABLE_STATUS_TEXT_RADIUS,
    TABLE_STATUS_Y,
} from "../../Constants";

export const TABLE_STATUS_CANVAS_WIDTH = 1024;
export const TABLE_STATUS_CANVAS_HEIGHT = 224;
export const TABLE_STATUS_ARC_SEGMENTS = 64;

/** Normalized vertical text baseline within the ribbon (0 = dealer edge, 1 = player edge). */
export const TABLE_STATUS_TEXT_V =
    (TABLE_STATUS_TEXT_RADIUS - TABLE_STATUS_INNER_RADIUS) / (TABLE_STATUS_OUTER_RADIUS - TABLE_STATUS_INNER_RADIUS);

export interface StatusArcGeometry {
    readonly positions: number[];
    readonly uvs: number[];
    readonly indices: number[];
}

export interface WorldPoint {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

/**
 * Builds vertex data for the curved status ribbon nested between the payout legend and the
 * insurance band. The top-down camera maps +X to screen-left, so U runs from +halfAngle (u = 0)
 * to -halfAngle (u = 1) to keep lettering readable. V = 0 is the inner (dealer) edge and V = 1
 * is the outer (player) edge, matching `DynamicTexture.update(false)`.
 */
export function buildStatusArcGeometry(
    innerRadius: number = TABLE_STATUS_INNER_RADIUS,
    outerRadius: number = TABLE_STATUS_OUTER_RADIUS,
    heightY: number = TABLE_STATUS_Y,
    halfAngle: number = TABLE_STATUS_HALF_ANGLE,
    segments: number = TABLE_STATUS_ARC_SEGMENTS,
): StatusArcGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
        const progress = i / segments;
        const angle = -halfAngle + 2 * halfAngle * progress;
        const sin = Math.sin(angle);
        const cos = Math.cos(angle);
        const u = 1 - progress;

        positions.push(innerRadius * sin, heightY, TABLE_ARC_CENTRE_Z + innerRadius * cos);
        uvs.push(u, 0);

        positions.push(outerRadius * sin, heightY, TABLE_ARC_CENTRE_Z + outerRadius * cos);
        uvs.push(u, 1);
    }

    for (let i = 0; i < segments; i++) {
        const inner = i * 2;
        const outer = inner + 1;
        const nextInner = inner + 2;
        const nextOuter = nextInner + 1;
        // Reversed winding so front faces point +Y toward the top-down camera (see TableGeometry).
        indices.push(inner, nextOuter, outer);
        indices.push(inner, nextInner, nextOuter);
    }

    return { positions, uvs, indices };
}

/** Maps a canvas UV coordinate on the status ribbon to a 3D world position. */
export function arcUvToWorld(
    u: number,
    v: number,
    heightY: number = TABLE_STATUS_Y,
    innerRadius: number = TABLE_STATUS_INNER_RADIUS,
    outerRadius: number = TABLE_STATUS_OUTER_RADIUS,
    halfAngle: number = TABLE_STATUS_HALF_ANGLE,
): WorldPoint {
    const angle = halfAngle * (1 - 2 * u);
    const radius = innerRadius + (outerRadius - innerRadius) * v;
    return {
        x: radius * Math.sin(angle),
        y: heightY,
        z: TABLE_ARC_CENTRE_Z + radius * Math.cos(angle),
    };
}
