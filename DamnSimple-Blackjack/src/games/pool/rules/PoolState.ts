import type { FlatVector } from "../../../casino/motion/FlatSurface";
import type { RandomInt } from "../../../core/RandomInt";
import { PoolRules, tableFor } from "./PoolRules";
import type { BallPlaces, CueStroke, PottedBall } from "./PoolShot";
import { isOnBed, PoolTable } from "./PoolTable";

/** The eight in eight-ball, and the black in blackball. */
export const EIGHT = 8;
export const NINE = 9;

/** Balls 1 to 7 and 9 to 15: solids and stripes, or reds and yellows. */
export type BallGroup = "low" | "high";

export type PoolFoul =
    /** A ball flew over the cushions. */
    | "off-table"
    | "scratch"
    /** In blackball, the cue ball may not hop over a ball. */
    | "jump"
    | "no-hit"
    | "wrong-ball"
    /** Nothing reached a cushion or a pocket after the hit. */
    | "no-cushion"
    /** Too few balls moved on the break. */
    | "weak-break"
    /** In blackball, only a ball of the other player went down. */
    | "other-group";

/** How the last shot went, for the players to read. */
export interface ShotReport {
    readonly player: number;
    readonly potted: readonly PottedBall[];
    readonly foul: PoolFoul | null;
    readonly wasBreak: boolean;
    /** Whether balls went down, but not the one that was called, or not where. */
    readonly isUncalled: boolean;
}

/** Where the player may put the cue ball before a shot. */
export type CueBallFreedom = "none" | "behind-line" | "anywhere";

export interface PoolState {
    readonly balls: BallPlaces;
    readonly player: number;
    readonly winner: number | null;
    readonly isBreak: boolean;
    /** What each player has to pot. Null while the table is open, and always in nine-ball. */
    readonly groups: readonly (BallGroup | null)[];
    readonly cueBall: CueBallFreedom;
    /** After a foul in blackball: a shot that may hit any ball first, and keeps the turn whatever it does. */
    readonly isFreeShot: boolean;
    readonly foulsInRow: readonly number[];
    readonly lastShot: ShotReport | null;
}

export interface PoolMove extends CueStroke {
    /** Where to put the cue ball first, or null to play it from where it lies. */
    readonly place: FlatVector | null;
    /** The ball that was called and its pocket. Null where the rules ask for no call. */
    readonly call: PoolCall | null;
}

export interface PoolCall {
    readonly ball: number;
    readonly pocket: number;
}

export function groupOf(ball: number): BallGroup | null {
    return ball === 0 || ball === EIGHT ? null : ball < EIGHT ? "low" : "high";
}

export function otherGroup(group: BallGroup): BallGroup {
    return group === "low" ? "high" : "low";
}

/** The numbers of the balls that are still on the table, without the cue ball. */
export function ballsLeft(balls: BallPlaces): number[] {
    return balls.flatMap((place, ball) => (place === null || ball === 0 ? [] : [ball]));
}

/** Whether a player has nothing left to pot but the eight. */
export function isOnEight({ groups }: PoolState, player: number, balls: BallPlaces): boolean {
    const group = groups[player];
    return group !== null && !ballsLeft(balls).some((ball) => groupOf(ball) === group);
}

/** The balls that the player may hit first. */
export function ballsOn(state: PoolState, { game }: PoolRules): number[] {
    const { balls, player, groups, isFreeShot, isBreak } = state;
    const left = ballsLeft(balls);
    if (game === "nine-ball") {
        return left.slice(0, 1);
    }
    if (isBreak || isFreeShot) {
        return left;
    }
    if (isOnEight(state, player, balls)) {
        return [EIGHT];
    }
    return left.filter((ball) => ball !== EIGHT && (groups[player] === null || groupOf(ball) === groups[player]));
}

/** The balls that do the player good in a pocket. */
export function ballsToPot(state: PoolState, rules: PoolRules): number[] {
    const mayPotEight = rules.game === "nine-ball" || isOnEight(state, state.player, state.balls);
    return ballsOn(state, rules).filter((ball) => ball !== EIGHT || mayPotEight);
}

/** The balls that the player may call for this shot. Empty where the rules ask for no call. */
export function ballsToCall(state: PoolState, rules: PoolRules): number[] {
    const { isBreak, isFreeShot, player, balls, winner } = state;
    const isNineBall = rules.game === "nine-ball";
    const isOnLast = !isNineBall && isOnEight(state, player, balls);
    const isAsked = rules.calls === "every" ? isOnLast || !isFreeShot : rules.calls === "last" && isOnLast;
    if (isBreak || winner !== null || !isAsked) {
        return [];
    }
    // In nine-ball, only the ball that is hit first is laid down. Any other may then go in.
    return isNineBall ? ballsLeft(balls) : ballsToPot(state, rules);
}

export function mustCall(state: PoolState, rules: PoolRules): boolean {
    return ballsToCall(state, rules).length > 0;
}

/** Whether a ball can lie here without touching another one or a cushion. */
export function isFree(table: PoolTable, balls: BallPlaces, ball: number, place: FlatVector): boolean {
    const radius = ball === 0 ? table.cueBallRadius : table.ballRadius;
    const isClear = balls.every((other, index) => {
        if (other === null || index === ball) {
            return true;
        }
        const reach = radius + (index === 0 ? table.cueBallRadius : table.ballRadius);
        return (other.x - place.x) ** 2 + (other.z - place.z) ** 2 > reach * reach;
    });
    return isOnBed(table, place, radius) && isClear;
}

export function canPlaceCueBall(state: PoolState, rules: PoolRules, place: FlatVector): boolean {
    const table = tableFor(rules);
    const isAllowed = state.cueBall === "anywhere" || (state.cueBall === "behind-line" && place.x <= table.headLine);
    return isAllowed && isFree(table, state.balls, 0, place);
}

/** Puts the cue ball where the player wants it. Null if it may not go there. */
export function withCueBall(state: PoolState, rules: PoolRules, place: FlatVector | null): PoolState | null {
    if (place === null) {
        return state;
    }
    const balls = [place, ...state.balls.slice(1)];
    return canPlaceCueBall(state, rules, place) ? { ...state, balls } : null;
}

/** The free place nearest to a spot, looking along the length of the table. */
export function freePlaceNear(
    table: PoolTable,
    balls: BallPlaces,
    ball: number,
    x: number,
    toward: 1 | -1,
): FlatVector {
    const step = table.ballRadius / 4;
    const reach = Math.ceil(table.length / step);
    for (const direction of [toward, -toward]) {
        for (let index = 0; index <= reach; index++) {
            const place = { x: x + direction * index * step, z: 0 };
            if (isFree(table, balls, ball, place)) {
                return place;
            }
        }
    }
    // Every place on the long line is taken, which fifteen balls cannot do.
    return { x, z: 0 };
}

/** Half the square root of three: how far apart the rows of a rack are, in balls. */
const ROW_GAP = 0.8660254037844386;
/** Balls are racked this far apart, give or take, in metres. A tight rack is what makes it scatter. */
const RACK_GAP = 0.00002;
const JITTER_STEPS = 1_000;

function shuffled<T>(items: readonly T[], randomInt: RandomInt): T[] {
    const left = [...items];
    return items.map(() => left.splice(randomInt(left.length), 1)[0]);
}

/** Which ball lies at each place of the rack, row by row from the front. */
function rackOrder({ game }: PoolRules, randomInt: RandomInt): { rows: readonly number[]; order: number[] } {
    if (game === "nine-ball") {
        const [second, ...rest] = shuffled([2, 3, 4, 5, 6, 7, 8], randomInt);
        return { rows: [1, 2, 3, 2, 1], order: [1, second, ...rest.slice(0, 2), NINE, ...rest.slice(2)] };
    }
    const rows = [1, 2, 3, 4, 5];
    if (game === "blackball") {
        // Reds and yellows always lie the same way round the black.
        const [red, yellow] = [
            [1, 2, 3, 4, 5, 6, 7],
            [9, 10, 11, 12, 13, 14, 15],
        ];
        const pattern = "RYRR8YYRYRYYRYR";
        const next = { R: red, Y: yellow };
        return { rows, order: [...pattern].map((mark) => (mark === "8" ? EIGHT : next[mark as "R" | "Y"].shift()!)) };
    }
    // The eight is in the middle, and the back corners hold one solid and one stripe.
    const [solid, ...solids] = shuffled([1, 2, 3, 4, 5, 6, 7], randomInt);
    const [stripe, ...stripes] = shuffled([9, 10, 11, 12, 13, 14, 15], randomInt);
    const corners = shuffled([solid, stripe], randomInt);
    const others = shuffled([...solids, ...stripes], randomInt);
    return {
        rows,
        order: [...others.slice(0, 4), EIGHT, ...others.slice(4, 9), corners[0], ...others.slice(9), corners[1]],
    };
}

/** Sets the balls up for a break. */
export function rackBalls(rules: PoolRules, randomInt: RandomInt): BallPlaces {
    const table = tableFor(rules);
    const { rows, order } = rackOrder(rules, randomInt);
    const gap = 2 * table.ballRadius + RACK_GAP;
    // In blackball the black lies on the spot, and otherwise the ball in front.
    const front = table.footSpot - (rules.game === "blackball" ? 2 * ROW_GAP * gap : 0);
    const jitter = (): number => ((randomInt(JITTER_STEPS) / JITTER_STEPS - 0.5) * RACK_GAP) / 2;
    const balls: (FlatVector | null)[] = Array.from({ length: order.length + 1 }, () => null);
    balls[0] = { x: table.headLine, z: 0 };
    let index = 0;
    rows.forEach((count, row) => {
        for (let place = 0; place < count; place++) {
            balls[order[index++]] = {
                x: front + row * ROW_GAP * gap + jitter(),
                z: (place - (count - 1) / 2) * gap + jitter(),
            };
        }
    });
    return balls;
}
