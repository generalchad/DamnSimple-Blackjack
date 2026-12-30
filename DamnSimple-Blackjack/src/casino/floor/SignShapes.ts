/** A point on a sign in metres from its middle, with +x to the reader's right. */
export type SignPoint = readonly [x: number, y: number];
/** A closed line of points, counterclockwise. */
export type SignOutline = readonly SignPoint[];
/** Makes an outline that is exactly this wide and high. */
export type SignShape = (width: number, height: number) => SignOutline;

const CURVE_STEPS = 14;

/** Points along part of an ellipse. Angles are in radians from +x, counterclockwise. */
function arc(x: number, y: number, radiusX: number, radiusY: number, from: number, to: number): SignPoint[] {
    return Array.from({ length: CURVE_STEPS + 1 }, (_, step) => {
        const turn = from + ((to - from) * step) / CURVE_STEPS;
        return [x + Math.cos(turn) * radiusX, y + Math.sin(turn) * radiusY] as const;
    });
}

/** Points along the top of a sign from right to left, for each share of the way from -1 at the left to 1. */
function topEdge(halfWidth: number, heightAt: (share: number) => number, steps = 48): SignPoint[] {
    return Array.from({ length: steps + 1 }, (_, step) => {
        const share = 1 - (2 * step) / steps;
        return [share * halfWidth, heightAt(share)] as const;
    });
}

const QUARTER = Math.PI / 2;

/** Its outlines all stand on their middle, so half the width and height go to each side. */
export const SIGN_SHAPES = {
    plain: (width, height) => {
        const [x, y] = [width / 2, height / 2];
        return [
            [-x, -y],
            [x, -y],
            [x, y],
            [-x, y],
        ];
    },
    /** An old admission ticket, with a bite out of each corner. */
    ticket: (width, height) => {
        const [x, y, bite] = [width / 2, height / 2, 0.17];
        return [
            ...arc(-x, -y, bite, bite, QUARTER, 0),
            ...arc(x, -y, bite, bite, 2 * QUARTER, QUARTER),
            ...arc(x, y, bite, bite, 3 * QUARTER, 2 * QUARTER),
            ...arc(-x, y, bite, bite, 4 * QUARTER, 3 * QUARTER),
        ];
    },
    /** The round top of an old slot machine or jukebox. */
    dome: (width, height) => {
        const [x, y] = [width / 2, height / 2];
        const rise = height * 0.55;
        return [[-x, -y], [x, -y], [x, y - rise], ...arc(0, y - rise, x * 0.94, rise, 0, 2 * QUARTER), [-x, y - rise]];
    },
    /** A long lozenge with points at its ends. */
    lozenge: (width, height) => {
        const [x, y, point] = [width / 2, height / 2, height * 0.42];
        return [
            [-x, 0],
            [point - x, -y],
            [x - point, -y],
            [x, 0],
            [x - point, y],
            [point - x, y],
        ];
    },
    /** Wide at its ends and narrow in the middle, as a bow tie. */
    bow: (width, height) => {
        const [x, y] = [width / 2, height / 2];
        const edge = (share: number): number => y * (0.7 + 0.3 * Math.abs(share) ** 1.6);
        const top = topEdge(x, edge);
        return [...top.map(([px, py]) => [-px, -py] as const), ...top];
    },
    oval: (width, height) =>
        // A little squarer than an ellipse, so that words fit.
        Array.from({ length: 72 }, (_, step) => {
            const turn = (step / 72) * 2 * Math.PI;
            const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
            const round = (part: number): number => Math.sign(part) * Math.abs(part) ** 0.78;
            return [(round(cos) * width) / 2, (round(sin) * height) / 2] as const;
        }),
    /** A board with a curved crown, as it hangs outside a tavern. */
    tavern: (width, height) => {
        const [x, y, crown] = [width / 2, height / 2, height * 0.26];
        const rise = (share: number): number => {
            const near = Math.abs(share) / 0.62;
            return near >= 1 ? 0 : crown * (0.5 + 0.5 * Math.cos(near * Math.PI));
        };
        return [[-x, -y], [x, -y], ...topEdge(x, (share) => y - crown + rise(share))];
    },
    pill: (width, height) => {
        const [x, y] = [width / 2 - height / 2, height / 2];
        return [...arc(x, 0, y, y, -QUARTER, QUARTER), ...arc(-x, 0, y, y, QUARTER, 3 * QUARTER)];
    },
    /** A roof with upturned eaves over a narrower board. */
    pagoda: (width, height) => {
        const [x, y] = [width / 2, height / 2];
        const [wall, eave, roof] = [x * 0.88, y - height * 0.34, height * 0.34];
        const slope = topEdge(x, (share) => {
            const out = Math.max(0, (Math.abs(share) - 0.3) / 0.7);
            // Steep below the ridge, level further out, and up again at the tip.
            return eave + roof * (1 - Math.sin(out * QUARTER) * 0.95) + roof * 0.4 * out ** 6;
        });
        return [
            [-wall, -y],
            [wall, -y],
            [wall, eave - 0.02],
            [x * 0.95, eave - 0.02],
            ...slope,
            [-x * 0.95, eave - 0.02],
            [-wall, eave - 0.02],
        ];
    },
    /** Lobes that climb to a point, as over a gate in Rajasthan. */
    cusped: (width, height) => {
        const [x, y, rise] = [width / 2, height / 2, height * 0.42];
        const lobes = 3;
        return [
            [-x, -y],
            [x, -y],
            ...topEdge(
                x,
                (share) => {
                    const climbed = 1 - Math.abs(share);
                    const lobe = Math.min(lobes - 1, Math.floor(climbed * lobes));
                    const along = climbed * lobes - lobe;
                    const step = rise / lobes;
                    return y - rise + step * (lobe + Math.sin(along * QUARTER) ** 0.8);
                },
                60,
            ),
        ];
    },
    /** The end of a cabin, with a low roof. */
    gable: (width, height) => {
        const [x, y, rise] = [width / 2, height / 2, height * 0.36];
        const wall = x * 0.93;
        return [
            [-wall, -y],
            [wall, -y],
            [wall, y - rise - 0.02],
            [x, y - rise - 0.05],
            [x, y - rise + 0.06],
            [0, y],
            [-x, y - rise + 0.06],
            [-x, y - rise - 0.05],
            [-wall, y - rise - 0.02],
        ];
    },
    /** Lobes all round, as a cloud or a hedge. */
    cloud: (width, height) => {
        const lobes = 14;
        const steps = lobes * 10;
        const bulge = 0.07;
        return Array.from({ length: steps }, (_, step) => {
            const turn = (step / steps) * 2 * Math.PI;
            const round = (part: number): number => Math.sign(part) * Math.abs(part) ** 0.7;
            const lobe = 1 - bulge + bulge * Math.abs(Math.cos((turn * lobes) / 2)) ** 0.6;
            return [(round(Math.cos(turn)) * width * lobe) / 2, (round(Math.sin(turn)) * height * lobe) / 2] as const;
        });
    },
    /** Leans forward, as everything fast did in the fifties. */
    slant: (width, height) => {
        const [x, y, lean] = [width / 2, height / 2, height * 0.24];
        return [
            [-x, -y],
            [x - lean, -y],
            [x, y],
            [lean - x, y],
        ];
    },
    /** Steps up to its middle, as the top of a tower. */
    stepped: (width, height) => {
        const [x, y, step] = [width / 2, height / 2, height * 0.13];
        const right = [
            [x, y - 2 * step],
            [x * 0.78, y - 2 * step],
            [x * 0.78, y - step],
            [x * 0.52, y - step],
            [x * 0.52, y],
        ] as const;
        return [[-x, -y], [x, -y], ...right, ...[...right].reverse().map(([px, py]) => [-px, py] as const)];
    },
} as const satisfies Readonly<Record<string, SignShape>>;

export type SignShapeName = keyof typeof SIGN_SHAPES;

/** The same line of points, this far inside. */
export function insetOutline(outline: SignOutline, by: number): SignOutline {
    const count = outline.length;
    const inwards = outline.map(([x, y], index): SignPoint => {
        const [nextX, nextY] = outline[(index + 1) % count];
        const length = Math.hypot(nextX - x, nextY - y) || 1;
        return [(y - nextY) / length, (nextX - x) / length];
    });
    return outline.map(([x, y], index) => {
        const [before, after] = [inwards[(index + count - 1) % count], inwards[index]];
        const [inX, inY] = [before[0] + after[0], before[1] + after[1]];
        // At a sharp point the lines meet far inside, and there it stops early.
        const share = by / Math.max(0.6, 1 + before[0] * after[0] + before[1] * after[1]);
        return [x + inX * share, y + inY * share];
    });
}

/**
 * Spreads points evenly along a closed line.
 * @param gap About how far apart they are.
 * @param multiple Their number is a multiple of this.
 */
export function spreadAlong(outline: SignOutline, gap: number, multiple: number): SignPoint[] {
    const sides = outline.map((from, index) => {
        const to = outline[(index + 1) % outline.length];
        return { from, to, length: Math.hypot(to[0] - from[0], to[1] - from[1]) };
    });
    const total = sides.reduce((sum, { length }) => sum + length, 0);
    const count = Math.max(multiple, Math.round(total / gap / multiple) * multiple);
    const points: SignPoint[] = [];
    let start = 0;
    for (const { from, to, length } of sides) {
        while (points.length < count && (points.length * total) / count < start + length) {
            const share = ((points.length * total) / count - start) / length;
            points.push([from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]);
        }
        start += length;
    }
    return points;
}
