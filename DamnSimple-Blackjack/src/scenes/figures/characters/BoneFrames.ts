import type { BodyFrame } from "../Skeleton";
import { between, crossed, distance, dot, moved, Point, squareTo, UP, wayTo } from "../Space";
import { BoneName, BONES, REST } from "./CharacterBones";

/** Where a bone is, and the ways that the right, the top and the front of what hangs from it go. */
export interface BonePlace {
    readonly at: Point;
    readonly right: Point;
    readonly up: Point;
    readonly ahead: Point;
}

const NOWHERE: Point = { x: 0, y: 0, z: 0 };
/** Where the waist closes for somebody who looks down at themselves: above the hips, and behind their middle. */
const WAIST = { up: 0.17, back: 0.06 };
/** For the same eyes a body is this much flatter, or it would hide its own feet. */
const FLATTER = 0.62;

/** Upright along one way, with the right side as near to another as it can be. */
function uprightAlong(at: Point, up: Point, right: Point): BonePlace {
    const side = squareTo(up, right);
    return { at, up, right: side, ahead: crossed(side, up) };
}

/** Swings what hangs down from a bone into another direction, by the shortest way, so that it does not twist. */
function swung({ right, up, ahead }: BonePlace, at: Point, along: Point): BonePlace {
    const down = moved(NOWHERE, [up, -1]);
    const axis = crossed(down, along);
    const cosine = dot(down, along);
    // Straight up, every way round is as short.
    const share = 1 / Math.max(1e-3, 1 + cosine);
    const swing = (way: Point): Point =>
        moved(NOWHERE, [way, cosine], [crossed(axis, way), 1], [axis, dot(axis, way) * share]);
    return { at, right: swing(right), up: moved(NOWHERE, [along, -1]), ahead: swing(ahead) };
}

function sized({ at, right, up, ahead }: BonePlace, wide: number, long = wide): BonePlace {
    const by = (way: Point, size: number): Point => moved(NOWHERE, [way, size]);
    return { at, right: by(right, wide), up: by(up, long), ahead: by(ahead, wide) };
}

/** As good as a point. It still has directions, because light needs them. */
function shrunkTo(at: Point, bone: BonePlace): BonePlace {
    return sized({ ...bone, at }, 1e-3);
}

/** For somebody who looks down at themselves. */
function flattened(bone: BonePlace, isSeenFromInside: boolean): BonePlace {
    return isSeenFromInside ? { ...bone, ahead: moved(NOWHERE, [bone.ahead, FLATTER]) } : bone;
}

/**
 * Where the bones of a character go for the body of a figure.
 * @param isSeenFromInside Leaves out what the character's own eyes would look through. It shrinks to a point where the
 * rest of the body ends, which closes the body there.
 */
export function placeBones(body: BodyFrame, isSeenFromInside: boolean): Readonly<Record<BoneName, BonePlace>> {
    const { size, hips, chest, shoulders, pelvis, head, arms, legs } = body;
    const spine = wayTo(hips, chest);
    const torso = uprightAlong(chest, spine, shoulders);
    const seat = uprightAlong(hips, wayTo(NOWHERE, between(UP, spine, 0.5)), pelvis);
    const long = (from: Point, to: Point, upper: BoneName, lower: BoneName): number =>
        distance(from, to) / distance(REST[upper], REST[lower]);
    const placed = (["left", "right"] as const).flatMap((side): [BoneName, BonePlace][] => {
        const { root, middle, end, isNearEyes } = arms[side];
        const upperArm = swung(torso, root, wayTo(root, middle));
        const lowerArm = swung(upperArm, middle, wayTo(middle, end));
        const leg = legs[side];
        const thigh = swung(seat, leg.root, wayTo(leg.root, leg.middle));
        const shin = swung(thigh, leg.middle, wayTo(leg.middle, leg.end));
        const top = squareTo(leg.sole, UP);
        return [
            [
                `${side}UpperArm`,
                isSeenFromInside && isNearEyes
                    ? shrunkTo(middle, upperArm)
                    : sized(upperArm, size, long(root, middle, `${side}UpperArm`, `${side}LowerArm`)),
            ],
            [`${side}LowerArm`, sized(lowerArm, size, distance(middle, end) / TO_HAND)],
            [
                `${side}Thigh`,
                flattened(
                    sized(thigh, size, long(leg.root, leg.middle, `${side}Thigh`, `${side}Shin`)),
                    isSeenFromInside,
                ),
            ],
            [`${side}Shin`, sized(shin, size, long(leg.middle, leg.end, `${side}Shin`, `${side}Foot`))],
            [`${side}Foot`, sized({ at: leg.end, right: crossed(top, leg.sole), up: top, ahead: leg.sole }, size)],
        ];
    });
    const waist = moved(hips, [spine, WAIST.up * size], [seat.ahead, -WAIST.back * size]);
    const skull = uprightAlong(head.at, head.up, head.right);
    const places: Partial<Record<BoneName, BonePlace>> = Object.fromEntries(placed);
    return {
        ...(places as Record<BoneName, BonePlace>),
        pelvis: flattened(sized(seat, size), isSeenFromInside),
        chest: isSeenFromInside ? shrunkTo(waist, torso) : sized(torso, size),
        head: isSeenFromInside ? shrunkTo(waist, skull) : sized(skull, size),
    };
}

/** From the elbow to the middle of the hand of a model, in metres. */
const TO_HAND = 0.33;

/**
 * Writes how each bone moves the model from the pose that it was made in, as one matrix after another.
 * @param unit How many units of the scene a metre has.
 */
export function writeBones(places: Readonly<Record<BoneName, BonePlace>>, unit: number, into: Float32Array): void {
    BONES.forEach((bone, index) => {
        const { at, right, up, ahead } = places[bone];
        const rest = REST[bone];
        const start = moved(at, [right, -rest.x], [up, -rest.y], [ahead, -rest.z]);
        [right, up, ahead, start].forEach(({ x, y, z }, row) => {
            into.set([x * unit, y * unit, z * unit, row === 3 ? 1 : 0], index * 16 + row * 4);
        });
    });
}

/** Where a spot beside a bone goes, given in metres from the bone's beginning in the pose of the model. */
export function besideBone({ at, right, up, ahead }: BonePlace, { x, y, z }: Point): Point {
    return moved(at, [right, x], [up, y], [ahead, z]);
}
