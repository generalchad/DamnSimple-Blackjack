// Read once, as in `ContactTimes`.
const { sqrt } = Math;

/** Pieces this close together, in metres, take a hit as one group. Hard balls squeeze by about as much. */
const NEAR = 0.0003;
/** How stiff the pieces are, for a mass of 1. A ball struck as hard as in a break gives by a quarter of a millimetre. */
const STIFFNESS = 4e10;
/** One moment of the squeeze, in seconds, and the most of them. A break needs a few hundred. */
const MOMENT = 2e-6;
const MOST_MOMENTS = 5_000;

/** A piece in a group. Its speed is changed in place. */
export interface GroupMember {
    readonly x: number;
    readonly z: number;
    readonly radius: number;
    readonly mass: number;
    readonly isInPlay: boolean;
    speedX: number;
    speedZ: number;
}

interface Touch {
    readonly first: number;
    readonly second: number;
    readonly towardX: number;
    readonly towardZ: number;
    readonly gap: number;
}

function gapBetween(a: GroupMember, b: GroupMember): number {
    const [x, z] = [b.x - a.x, b.z - a.z];
    return sqrt(x * x + z * z) - a.radius - b.radius;
}

/** Two pieces that hit each other, and every piece that touches them, or touches one that does. */
export function groupRound<Member extends GroupMember>(
    first: Member,
    second: Member,
    all: readonly Member[],
): Member[] {
    const group = [first, second];
    for (let index = 0; index < group.length; index++) {
        for (const other of all) {
            if (other.isInPlay && !group.includes(other) && gapBetween(group[index], other) < NEAR) {
                group.push(other);
            }
        }
    }
    return group;
}

/**
 * Passes a hit through pieces that touch. Real ones squeeze together and spring apart all at once, which scatters a
 * rack. Passing it on from pair to pair instead would send it out at the corners and leave the middle standing.
 *
 * @param bounce How much of their speed two pieces keep when they part.
 */
export function hitGroup(group: readonly GroupMember[], bounce: number): void {
    const touches = findTouches(group);
    // How far each piece has moved since the hit. It is far too little to show, so nobody needs it afterwards.
    const [movedX, movedZ] = [group.map(() => 0), group.map(() => 0)];
    const kept = bounce * bounce;
    let isPressed = true;
    for (let moment = 0; moment < MOST_MOMENTS && isPressed; moment++) {
        isPressed = moment === 0;
        for (const { first, second, towardX, towardZ, gap } of touches) {
            const [a, b] = [group[first], group[second]];
            const squeeze =
                (movedX[first] - movedX[second]) * towardX + (movedZ[first] - movedZ[second]) * towardZ - gap;
            if (squeeze <= 0) {
                continue;
            }
            isPressed = true;
            const closing = (a.speedX - b.speedX) * towardX + (a.speedZ - b.speedZ) * towardZ;
            // What is lost is lost while they spring apart.
            const push = STIFFNESS * squeeze * sqrt(squeeze) * (closing < 0 ? kept : 1) * MOMENT;
            a.speedX -= (push / a.mass) * towardX;
            a.speedZ -= (push / a.mass) * towardZ;
            b.speedX += (push / b.mass) * towardX;
            b.speedZ += (push / b.mass) * towardZ;
        }
        for (let index = 0; index < group.length; index++) {
            movedX[index] += group[index].speedX * MOMENT;
            movedZ[index] += group[index].speedZ * MOMENT;
        }
    }
}

function findTouches(group: readonly GroupMember[]): Touch[] {
    return group.flatMap((a, first) =>
        group.slice(first + 1).flatMap((b, index) => {
            const gap = gapBetween(a, b);
            if (gap >= NEAR) {
                return [];
            }
            const distance = gap + a.radius + b.radius;
            const [towardX, towardZ] = [(b.x - a.x) / distance, (b.z - a.z) / distance];
            // The two that hit each other may lie a rounding error inside each other.
            return [{ first, second: first + 1 + index, towardX, towardZ, gap: gap < 0 ? 0 : gap }];
        }),
    );
}
