import { distanceBetween, FloorPoint } from "../floor/FloorGeometry";
import { FloorOutline, outlineArea, outlineContains, OutlineCorner, outlineThrough } from "../floor/FloorOutline";
import { bendOf, FloorPath, leftOf, lengthOf, nearestOn, pieceOf, reversed } from "../floor/FloorPath";
import { exact, SAME_LINE, toTenthOfMillimetre } from "./SharedWalls";

/** Two ends this close together, in metres, are one corner. */
const SAME_PLACE = 0.02;
/** In square metres. Less than this is only the edge of a room. */
const SMALLEST_PIECE = 0.5;

/**
 * The part of a room's floor that no other room has, with walls that follow theirs, so that a doorway fits
 * between. The largest piece, if the others cut it apart. Null if nothing is left of it.
 */
export function fitAround(corners: readonly OutlineCorner[], others: readonly FloorOutline[]): OutlineCorner[] | null {
    let sides: readonly FloorPath[] | null = outlineThrough(corners).sides;
    for (const other of others) {
        sides = sides === null ? null : cutAway(outlineThrough(cornersOf(sides)), other);
    }
    return sides === null ? null : cornersOf(sides);
}

/** The corners of a closed line of paths that has the inside on its left. */
export function cornersOf(sides: readonly FloorPath[]): OutlineCorner[] {
    return sides.map((side) => {
        const bend = toTenthOfMillimetre(bendOf(side));
        return bend === 0 ? exact(side.from) : { ...exact(side.from), bend };
    });
}

/** What is left of the floor inside one outline without that inside another. */
function cutAway(room: FloorOutline, other: FloorOutline): FloorPath[] | null {
    const kept = room.sides
        .flatMap((side) => cutWhereMet(side, other.sides))
        .filter((piece) => isOutside(piece, other));
    if (kept.length === 0) {
        return null;
    }
    const inner = other.sides
        .flatMap((side) => cutWhereMet(side, room.sides))
        .filter((piece) => {
            const { point, isOn } = placeOn(room, piece);
            return !isOn && outlineContains(room, point);
        })
        .map(reversed);
    if (inner.length === 0 && kept.length === room.sides.length) {
        return [...room.sides];
    }
    const [largest] = closedLines([...kept, ...inner])
        .map((line) => ({ line, area: outlineArea(outlineThrough(cornersOf(line))) }))
        .filter(({ area }) => area >= SMALLEST_PIECE)
        .sort((a, b) => b.area - a.area);
    return largest === undefined ? null : joinStraight(largest.line);
}

/** Whether a piece of a room's side has none of the other's floor behind it. */
function isOutside(piece: FloorPath, other: FloorOutline): boolean {
    const { point, isOn, side } = placeOn(other, piece);
    if (!isOn) {
        return !outlineContains(other, point);
    }
    // On the same line, the two rooms are on opposite sides of it, or on the same one.
    const [mine, theirs] = [leftOf(piece, lengthOf(piece) / 2), leftOf(side, nearestOn(side, point).along)];
    return mine.x * theirs.x + mine.z * theirs.z < 0;
}

/** The middle of a piece, and whether it lies on an outline. */
function placeOn({ sides }: FloorOutline, piece: FloorPath): { point: FloorPoint; isOn: boolean; side: FloorPath } {
    const point = pieceOf(piece, lengthOf(piece) / 2, lengthOf(piece)).from;
    const [side] = [...sides].sort((a, b) => nearestOn(a, point).distance - nearestOn(b, point).distance);
    return { point, side, isOn: nearestOn(side, point).distance <= SAME_LINE };
}

/** A path in pieces, cut wherever one of the others touches or crosses it. */
function cutWhereMet(path: FloorPath, others: readonly FloorPath[]): FloorPath[] {
    const length = lengthOf(path);
    const met = others.flatMap((other) => meetings(path, other)).map((point) => nearestOn(path, point).along);
    const marks = [0, ...met.sort((a, b) => a - b), length].filter(
        (mark, index, all) => index === 0 || mark - all[index - 1] > SAME_PLACE,
    );
    // A cut right before the end would leave a sliver there.
    const cuts = marks.filter((mark) => mark < length - SAME_PLACE);
    return cuts.map((start, index) => pieceOf(path, start, cuts[index + 1] ?? length));
}

/** The points where two paths meet. */
function meetings(a: FloorPath, b: FloorPath): FloorPoint[] {
    return [...crossingsOf(a, b), b.from, b.to].filter(
        (point) => nearestOn(a, point).distance <= SAME_LINE && nearestOn(b, point).distance <= SAME_LINE,
    );
}

/** Where the whole lines and circles that two paths are part of cross. */
function crossingsOf(a: FloorPath, b: FloorPath): FloorPoint[] {
    if (a.kind === "arc" && b.kind === "arc") {
        const apart = distanceBetween(a.centre, b.centre);
        if (apart < SAME_LINE) {
            return [];
        }
        // The crossings are on a line at right angles to the one between the centres.
        const along = (apart ** 2 + a.curveRadius ** 2 - b.curveRadius ** 2) / (2 * apart);
        const ahead = { x: (b.centre.x - a.centre.x) / apart, z: (b.centre.z - a.centre.z) / apart };
        return onCircle(a.centre, ahead, along, a.curveRadius);
    }
    if (a.kind === "arc") {
        return crossingsOf(b, a);
    }
    const length = lengthOf(a);
    const ahead = { x: (a.to.x - a.from.x) / length, z: (a.to.z - a.from.z) / length };
    // The way from the first line's start, straight away from the line.
    const across = { x: ahead.z, z: -ahead.x };
    const offset = ({ x, z }: FloorPoint): number => (x - a.from.x) * across.x + (z - a.from.z) * across.z;
    if (b.kind === "arc") {
        return onCircle(b.centre, across, -offset(b.centre), b.curveRadius);
    }
    const [start, end] = [offset(b.from), offset(b.to)];
    if (Math.abs(start - end) < SAME_LINE) {
        return [];
    }
    const share = start / (start - end);
    return [{ x: b.from.x + (b.to.x - b.from.x) * share, z: b.from.z + (b.to.z - b.from.z) * share }];
}

/** The two points of a circle that are `along` from its centre in one direction. */
function onCircle(centre: FloorPoint, ahead: FloorPoint, along: number, radius: number): FloorPoint[] {
    // Where the two only just touch, rounding must not lose the point.
    const reach = Math.sqrt(Math.max(0, radius ** 2 - along ** 2));
    return [reach, -reach].map((side) => ({
        x: centre.x + ahead.x * along - ahead.z * side,
        z: centre.z + ahead.z * along + ahead.x * side,
    }));
}

/** Strings pieces together, end to start, into lines that close. */
function closedLines(pieces: readonly FloorPath[]): FloorPath[][] {
    const left = [...pieces];
    const lines: FloorPath[][] = [];
    for (let first = left.shift(); first !== undefined; first = left.shift()) {
        const line = [first];
        while (distanceBetween(line[line.length - 1].to, first.from) > SAME_PLACE) {
            const end = line[line.length - 1].to;
            const next = left.findIndex(({ from }) => distanceBetween(from, end) <= SAME_PLACE);
            if (next < 0) {
                break;
            }
            line.push(...left.splice(next, 1));
        }
        if (line.length > 1 && distanceBetween(line[line.length - 1].to, first.from) <= SAME_PLACE) {
            lines.push(line);
        }
    }
    return lines;
}

/** Joins sides that carry on in the same line or curve, so that cutting leaves no corners behind that turn nothing. */
function joinStraight(line: readonly FloorPath[]): FloorPath[] {
    const joined: FloorPath[] = [];
    for (const side of line) {
        const last = joined[joined.length - 1];
        const both = last === undefined ? null : joinedPath(last, side);
        joined.splice(both === null ? joined.length : -1, 1, both ?? side);
    }
    const around = joined.length > 2 ? joinedPath(joined[joined.length - 1], joined[0]) : null;
    return around === null ? joined : [around, ...joined.slice(1, -1)];
}

/** Two paths in a row as one, or null if they turn a corner or would curve more than half way round. */
export function joinedPath(first: FloorPath, second: FloorPath): FloorPath | null {
    if (first.kind === "line" && second.kind === "line") {
        const whole: FloorPath = { kind: "line", from: first.from, to: second.to };
        const isStraight = lengthOf(whole) > 0 && nearestOn(whole, first.to).distance <= SAME_LINE / 2;
        return isStraight ? whole : null;
    }
    if (first.kind === "line" || second.kind === "line") {
        return null;
    }
    const sweep = first.sweep + second.sweep;
    const isSameCurve =
        distanceBetween(first.centre, second.centre) <= SAME_LINE &&
        Math.sign(first.sweep) === Math.sign(second.sweep) &&
        Math.abs(sweep) <= Math.PI + 1e-3;
    return isSameCurve ? { ...first, to: second.to, sweep } : null;
}
