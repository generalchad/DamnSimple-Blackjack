import type { FlatVector } from "../../../casino/motion/FlatSurface";
import type { MatchLevel } from "../../../core/Match";
import type { RandomInt } from "../../../core/RandomInt";
import { PoolRules, tableFor } from "./PoolRules";
import { HARDEST_SHOT, playShot } from "./PoolShot";
import { ballsOn, ballsToPot, canPlaceCueBall, EIGHT, mustCall, PoolMove, PoolState } from "./PoolState";
import type { PoolTable } from "./PoolTable";

/** How far a shot may miss its line, as a share of the way, and how many shots the computer tries in its head. */
const SKILL = { easy: { miss: 0.022, tries: 0 }, hard: { miss: 0.0035, tries: 5 } } as const;
/** The thinnest cut it tries, as the cosine of the angle. */
const THINNEST_CUT = 0.25;
/** The flattest way into a side pocket. */
const FLATTEST_SIDE = 0.5;
/** Ways to look round for a ball that is hidden, and how many shots that may take. */
const ESCAPES = 14;
const NOISE_STEPS = 2_001;

interface Plan {
    readonly move: PoolMove;
    readonly ball: number;
    /** The higher, the easier. */
    readonly ease: number;
}

function minus(a: FlatVector, b: FlatVector): FlatVector {
    return { x: a.x - b.x, z: a.z - b.z };
}

function sizeOf({ x, z }: FlatVector): number {
    return Math.sqrt(x * x + z * z);
}

function unit(vector: FlatVector): FlatVector {
    const size = sizeOf(vector) || 1;
    return { x: vector.x / size, z: vector.z / size };
}

function along(from: FlatVector, way: FlatVector, distance: number): FlatVector {
    return { x: from.x + way.x * distance, z: from.z + way.z * distance };
}

/** Whether a ball that rolls straight from one place to another meets none but those left out. */
function isClear(
    state: PoolState,
    from: FlatVector,
    to: FlatVector,
    reach: number,
    without: readonly number[],
): boolean {
    const way = minus(to, from);
    const length = sizeOf(way);
    const { x, z } = unit(way);
    return state.balls.every((place, ball) => {
        if (place === null || without.includes(ball)) {
            return true;
        }
        const off = minus(place, from);
        const ahead = off.x * x + off.z * z;
        return ahead <= 0 || ahead >= length + reach || Math.abs(off.x * z - off.z * x) > reach;
    });
}

/** How hard to hit so that both balls get there, and the cue ball not much farther. */
function powerFor(cueWay: number, ballWay: number, cut: number): number {
    const needed = (cueWay + (1.6 * ballWay) / (cut * cut)) * 0.34;
    return Math.max(14, Math.min(78, Math.round(16 + needed * 38)));
}

/** Every pot that is on from where the cue ball lies, or from right behind the ball if it may go anywhere. */
function findPots(state: PoolState, rules: PoolRules): Plan[] {
    const table = tableFor(rules);
    const plans: Plan[] = [];
    for (const ball of ballsToPot(state, rules)) {
        const target = state.balls[ball]!;
        table.surface.pockets.forEach(({ position }, pocket) => {
            const toPocket = unit(minus(position, target));
            const isSide = position.x === 0;
            if (isSide && Math.abs(toPocket.z) < FLATTEST_SIDE) {
                return;
            }
            // Aiming at the mouth and not at the back keeps the ball off the near jaw.
            const ghost = along(target, toPocket, -(table.ballRadius + table.cueBallRadius));
            if (!isClear(state, target, position, 2 * table.ballRadius, [0, ball])) {
                return;
            }
            for (const place of cueBallPlaces(state, rules, ghost, toPocket)) {
                const cue = place ?? state.balls[0]!;
                const aim = minus(ghost, cue);
                const [cueWay, ballWay] = [sizeOf(aim), sizeOf(minus(position, target))];
                const way = unit(aim);
                const cut = way.x * toPocket.x + way.z * toPocket.z;
                const reach = table.ballRadius + table.cueBallRadius;
                if (cut < THINNEST_CUT || !isClear(state, cue, ghost, reach, [0, ball])) {
                    continue;
                }
                const power = powerFor(cueWay, ballWay, cut);
                const move = { aim: way, power, follow: 0, side: 0, raise: 0, place, call: { ball, pocket } };
                plans.push({ move, ball, ease: (cut * cut) / ((0.3 + cueWay) * (0.2 + ballWay)) });
            }
        });
    }
    plans.sort((one, other) => other.ease - one.ease);
    return plans;
}

function cueBallPlaces(
    state: PoolState,
    rules: PoolRules,
    ghost: FlatVector,
    toPocket: FlatVector,
): (FlatVector | null)[] {
    const behind = [0.35, 0.15, 0.7].map((distance) => along(ghost, toPocket, -distance));
    return [null, ...behind.filter((place) => canPlaceCueBall(state, rules, place))];
}

function isGood(state: PoolState, rules: PoolRules, { move, ball }: Plan): boolean {
    const table = tableFor(rules);
    const isCalled = mustCall(state, rules);
    const balls = move.place === null ? state.balls : [move.place, ...state.balls.slice(1)];
    const { potted, firstHit } = playShot(table, balls, move);
    const mayPotEight = ball === EIGHT || rules.game === "nine-ball";
    return (
        firstHit === ball &&
        potted.some((one) => one.ball === ball && (!isCalled || one.pocket === move.call?.pocket)) &&
        potted.every((one) => one.ball !== 0 && (one.ball !== EIGHT || mayPotEight))
    );
}

/** Hits a ball it may hit, straight or off a cushion, when there is nothing to pot. */
function findEscape(state: PoolState, rules: PoolRules, tries: number, randomInt: RandomInt): PoolMove {
    const table = tableFor(rules);
    const on = ballsOn(state, rules);
    const cue = state.balls[0]!;
    const reach = table.ballRadius + table.cueBallRadius;
    const simple = { follow: 0, side: 0, raise: 0, place: null, call: { ball: on[0], pocket: 0 } };
    const inSight = on.filter((ball) => isClear(state, cue, state.balls[ball]!, reach, [0, ball]));
    if (inSight.length > 0) {
        return { ...simple, aim: unit(minus(state.balls[inSight[0]]!, cue)), power: 38 };
    }
    let aim = unit(minus(state.balls[on[0]]!, cue));
    for (let attempt = 0; attempt < tries; attempt++) {
        const candidate = mirrorAim(table, cue, state.balls[on[attempt % on.length]]!, attempt, randomInt);
        const { firstHit } = playShot(table, state.balls, { aim: candidate, power: 40, follow: 0, side: 0, raise: 0 });
        aim = candidate;
        if (firstHit !== null && on.includes(firstHit)) {
            break;
        }
    }
    return { ...simple, aim, power: 40 };
}

/** The way to a ball off one of the four cushions, a little to either side. */
function mirrorAim(
    table: PoolTable,
    cue: FlatVector,
    target: FlatVector,
    attempt: number,
    randomInt: RandomInt,
): FlatVector {
    const [endX, endZ] = [table.length / 2 - table.cueBallRadius, table.width / 2 - table.cueBallRadius];
    const mirrors = [
        { x: target.x, z: 2 * endZ - target.z },
        { x: target.x, z: -2 * endZ - target.z },
        { x: 2 * endX - target.x, z: target.z },
        { x: -2 * endX - target.x, z: target.z },
    ];
    const way = unit(minus(mirrors[attempt % mirrors.length], cue));
    const off = attempt < mirrors.length ? 0 : ((randomInt(NOISE_STEPS) - 1_000) / 1_000) * 0.08;
    return { x: way.x - way.z * off, z: way.z + way.x * off };
}

/** Where it breaks from depends on how the balls lie, so that whoever watches it can tell where it is going. */
function breakShot(state: PoolState, rules: PoolRules): PoolMove {
    const table = tableFor(rules);
    const side = Math.sign(Math.round((state.balls[2]?.z ?? 0) / table.ballRadius));
    const place = { x: table.headLine, z: side * table.width * 0.12 };
    const front = state.balls.reduce<FlatVector | null>(
        (nearest, ball, index) => (index === 0 || ball === null || (nearest && nearest.x <= ball.x) ? nearest : ball),
        null,
    )!;
    return { aim: unit(minus(front, place)), power: HARDEST_SHOT - 6, follow: 0, side: 0, raise: 0, place, call: null };
}

/** Looks for the easiest pot, tries the best few in its head if it plays well, and then misses a little. */
export function choosePoolMove(state: PoolState, rules: PoolRules, level: MatchLevel, randomInt: RandomInt): PoolMove {
    const { miss, tries } = SKILL[level];
    if (state.isBreak) {
        return breakShot(state, rules);
    }
    const plans = findPots(state, rules);
    const best = plans.slice(0, tries).find((plan) => isGood(state, rules, plan)) ?? plans[0];
    const move = best?.move ?? findEscape(state, rules, level === "hard" ? ESCAPES : 4, randomInt);
    const off = ((randomInt(NOISE_STEPS) - 1_000) / 1_000) * miss;
    const { aim } = move;
    return {
        ...move,
        aim: { x: aim.x - aim.z * off, z: aim.z + aim.x * off },
        call: mustCall(state, rules) ? move.call : null,
    };
}
