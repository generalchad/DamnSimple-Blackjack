/**
 * Where everything on the welcome sign sits, in the sign's own pixels: x runs right and y runs
 * down from the top-left corner of the box that holds the sign. The numbers are pure, so Jest
 * can check that the words fit on the face and that the bulbs run round the border.
 */

export interface Point {
    readonly x: number;
    readonly y: number;
}

export interface Box {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** A place for one control, given by its centre so rows line up on the sign's axis. */
export interface Slot {
    readonly center: Point;
    readonly width: number;
    readonly height: number;
}

/** One side of the sign: a quadratic Bézier from the previous corner to `end`. */
export interface OutlineEdge {
    readonly control: Point;
    readonly end: Point;
}

/** A closed outline: it starts at `start` and its last edge ends there again. */
export interface Outline {
    readonly start: Point;
    readonly edges: readonly OutlineEdge[];
}

/**
 * The sign's shape as shares of its box, after the Las Vegas sign: the side tips sit high, the
 * top is a shallow dome and the bottom runs down to a point.
 */
const SHAPE: Outline = {
    start: { x: 0, y: 0.4 },
    edges: [
        { control: { x: 0.1, y: 0.04 }, end: { x: 0.5, y: 0 } },
        { control: { x: 0.9, y: 0.04 }, end: { x: 1, y: 0.4 } },
        { control: { x: 0.7, y: 0.7 }, end: { x: 0.5, y: 1 } },
        { control: { x: 0.3, y: 0.7 }, end: { x: 0, y: 0.4 } },
    ],
};

const SIGN_WIDTH = 840;
const SIGN_CENTER_X = SIGN_WIDTH / 2;
const BODY: Box = { x: 20, y: 118, width: 800, height: 440 };
/** The lit border between the sign's edge and its face, which holds the marquee bulbs. */
const BAND_WIDTH = 28;
const DISC_DIAMETER = 66;
const DISC_GAP = 6;

export const WELCOME_SIGN = {
    width: SIGN_WIDTH,
    /** Leaves room under the point for the sign's shadow. */
    height: 580,
    body: BODY,
    bandWidth: BAND_WIDTH,
    bulb: {
        /** The gap the marquee aims for between bulb centres; the count rounds to fill the border. */
        spacing: 24,
        radius: 6,
    },
    /** Lit bulbs step one place along every `stepMs`, so every `phases`-th bulb is lit at once. */
    marquee: {
        phases: 3,
        stepMs: 140,
    },
    fade: {
        inMs: 450,
        outMs: 320,
        /** The sign grows from this scale to full size as it fades in, so it does not pop. */
        settleFromScale: 0.94,
    },
    /** The starburst on its post, off to the left as on the Las Vegas sign. */
    star: {
        center: { x: 262, y: 58 },
        outerRadius: 50,
        frameSize: 72,
        postWidth: 16,
    },
    welcome: {
        letters: "WELCOME",
        centerY: BODY.y + BAND_WIDTH,
        diameter: DISC_DIAMETER,
        gap: DISC_GAP,
    },
    slots: {
        taglineTo: { center: { x: 266, y: 226 }, width: 46, height: 30 },
        taglineName: { center: { x: 448, y: 222 }, width: 300, height: 74 },
        title: { center: { x: SIGN_CENTER_X, y: 300 }, width: 560, height: 84 },
        sitDown: { center: { x: SIGN_CENTER_X, y: 375 }, width: 250, height: 56 },
        playMoney: { center: { x: SIGN_CENTER_X, y: 432 }, width: 190, height: 56 },
        emblem: { center: { x: SIGN_CENTER_X, y: 481 }, width: 28, height: 28 },
    },
} as const;

export function insetBox(box: Box, inset: number): Box {
    return {
        x: box.x + inset,
        y: box.y + inset,
        width: box.width - 2 * inset,
        height: box.height - 2 * inset,
    };
}

/** The sign's shape stretched over `box`. The border and the face are the same shape in smaller boxes. */
export function outlineIn(box: Box): Outline {
    const place = (p: Point): Point => ({ x: box.x + p.x * box.width, y: box.y + p.y * box.height });
    return {
        start: place(SHAPE.start),
        edges: SHAPE.edges.map((edge) => ({ control: place(edge.control), end: place(edge.end) })),
    };
}

/** The sign's outer edge. */
export function signOutline(): Outline {
    return outlineIn(BODY);
}

/** The cream face inside the bulb border. */
export function faceOutline(): Outline {
    return outlineIn(insetBox(BODY, BAND_WIDTH));
}

/** The point at `t` (0 to 1) along a quadratic Bézier. */
export function pointOnEdge(from: Point, edge: OutlineEdge, t: number): Point {
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    return {
        x: a * from.x + b * edge.control.x + c * edge.end.x,
        y: a * from.y + b * edge.control.y + c * edge.end.y,
    };
}

/** Points along one edge from its start to its end, both included. */
export function sampleEdge(from: Point, edge: OutlineEdge, segments: number = 64): Point[] {
    return Array.from({ length: segments + 1 }, (_, i) => pointOnEdge(from, edge, i / segments));
}

/** The outline as a closed polygon; the first point is not repeated at the end. */
export function sampleOutline(outline: Outline, segmentsPerEdge: number = 64): Point[] {
    return edgePaths(outline, segmentsPerEdge).flatMap((path) => path.slice(0, -1));
}

export function pathLength(path: readonly Point[]): number {
    let length = 0;
    for (let i = 1; i < path.length; i++) {
        length += distance(path[i - 1], path[i]);
    }
    return length;
}

export function perimeter(polygon: readonly Point[]): number {
    return pathLength([...polygon, polygon[0]]);
}

/** `count` points an equal distance apart along an open path, from its start up to, not including, its end. */
export function spaceAlong(path: readonly Point[], count: number): Point[] {
    const step = pathLength(path) / count;
    const points: Point[] = [];
    let segment = 0;
    let segmentStart = 0;
    for (let i = 0; i < count; i++) {
        const target = i * step;
        while (segment < path.length - 2 && segmentStart + distance(path[segment], path[segment + 1]) < target) {
            segmentStart += distance(path[segment], path[segment + 1]);
            segment++;
        }
        const a = path[segment];
        const b = path[segment + 1];
        const length = distance(a, b);
        const t = length === 0 ? 0 : (target - segmentStart) / length;
        points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    return points;
}

/** `count` points an equal distance apart round a closed polygon, starting at its first point. */
export function spaceEvenly(polygon: readonly Point[], count: number): Point[] {
    return spaceAlong([...polygon, polygon[0]], count);
}

/**
 * The marquee bulbs along the middle of the border. Each edge is spaced on its own so a bulb
 * sits on every corner; spaced round the whole loop, the bulbs either side of a sharp tip crowd.
 */
export function bulbCenters(): Point[] {
    const { spacing } = WELCOME_SIGN.bulb;
    const { phases } = WELCOME_SIGN.marquee;
    const paths = edgePaths(outlineIn(insetBox(BODY, BAND_WIDTH / 2)));
    const lengths = paths.map(pathLength);
    const counts = lengths.map((length) => Math.max(1, Math.round(length / spacing)));
    // Whole sets of phases all the way round keep the chase from stuttering where the loop closes.
    while (sum(counts) % phases !== 0) {
        const sparsest = counts.reduce(
            (best, count, i) => (lengths[i] / count > lengths[best] / counts[best] ? i : best),
            0,
        );
        counts[sparsest]++;
    }
    return paths.flatMap((path, i) => spaceAlong(path, counts[i]));
}

/** The centres of the WELCOME discs, one per letter, in a row across the top of the sign. */
export function discCenters(): Point[] {
    const { letters, centerY, diameter, gap } = WELCOME_SIGN.welcome;
    const rowWidth = letters.length * diameter + (letters.length - 1) * gap;
    const firstX = SIGN_CENTER_X - rowWidth / 2 + diameter / 2;
    return Array.from(letters, (_, i) => ({ x: firstX + i * (diameter + gap), y: centerY }));
}

/** Which set of bulbs is lit `elapsedMs` after the marquee started. */
export function marqueePhase(elapsedMs: number): number {
    const { phases, stepMs } = WELCOME_SIGN.marquee;
    return Math.floor(Math.max(0, elapsedMs) / stepMs) % phases;
}

/** Whether a set of bulbs is lit. A still marquee, for players who ask for less motion, burns every bulb at once. */
export function isBulbSetLit(phase: number, elapsedMs: number, isStill: boolean): boolean {
    return isStill || marqueePhase(elapsedMs) === phase;
}

/** Eases a fade's progress (0 to 1) so it starts fast and settles gently. */
export function easeOutCubic(progress: number): number {
    const clamped = Math.min(1, Math.max(0, progress));
    return 1 - (1 - clamped) ** 3;
}

function edgePaths(outline: Outline, segmentsPerEdge: number = 64): Point[][] {
    let from = outline.start;
    return outline.edges.map((edge) => {
        const path = sampleEdge(from, edge, segmentsPerEdge);
        from = edge.end;
        return path;
    });
}

function sum(values: readonly number[]): number {
    return values.reduce((total, value) => total + value, 0);
}

function distance(a: Point, b: Point): number {
    return Math.hypot(b.x - a.x, b.y - a.y);
}
