import type { FlatVector } from "../../../casino/motion/FlatSurface";
import type { MatchLevel } from "../../../core/Match";
import type { RandomInt } from "../../../core/RandomInt";
import { distanceFromMiddle, LINES, sideOf, startNear, valueAt } from "./CrokinoleBoard";
import type { CrokinoleState } from "./CrokinoleEngine";
import type { CrokinoleRules } from "./CrokinoleRules";
import { DiscFlick, isFreeStart, playFlick } from "./CrokinoleShot";

/** How many shots it tries in its head, and how far it then misses: in the share of the way, and in power. */
const SKILL = { easy: { tries: 5, aim: 0.035, power: 5 }, hard: { tries: 22, aim: 0.006, power: 1 } } as const;
/** Places on the player's part of the line, from their left to their right, as shares of its half width. */
const STARTS = [0, -0.35, 0.35, -0.7, 0.7, -1, 1];
/** Gets a disc from the line to the middle, and no farther. */
const TO_THE_MIDDLE = 28;
const HIT_POWERS = [48, 34];

/** How much better off the player is after a shot. */
function worthOf(state: CrokinoleState, rules: CrokinoleRules, flick: DiscFlick): number {
    const { discs, player } = state;
    const { sunk, hasHitOther, hasReachedRing, discs: left } = playFlick(discs, flick, player);
    const hasTarget = discs.some(({ owner }) => owner !== player);
    if (hasTarget ? !hasHitOther : rules.noHiding && !hasReachedRing) {
        return -100;
    }
    const signOf = (owner: number): number => (owner === player ? 1 : -1);
    return (
        left.reduce((sum, disc) => sum + signOf(disc.owner) * valueAt(disc), 0) +
        sunk.reduce((sum, owner) => sum + signOf(owner) * 20, 0)
    );
}

function wayTo(target: FlatVector, place: FlatVector): FlatVector {
    const way = { x: target.x - place.x, z: target.z - place.z };
    const size = distanceFromMiddle(way);
    return { x: way.x / size, z: way.z / size };
}

function candidates({ discs, player }: CrokinoleState): DiscFlick[] {
    const side = sideOf(player);
    const starts = STARTS.map((share) =>
        startNear({ x: share * LINES.outer * 0.7, z: side * LINES.outer * 0.75 }, player),
    ).filter((place) => isFreeStart(discs, place));
    const others = discs.filter(({ owner }) => owner !== player);
    if (others.length === 0) {
        return starts.map((place) => ({ place, aim: wayTo({ x: 0, z: 0 }, place), power: TO_THE_MIDDLE }));
    }
    // The discs that score the most are the ones to be rid of first.
    const targets = [...others].sort((one, other) => valueAt(other) - valueAt(one));
    return HIT_POWERS.flatMap((power) =>
        starts.flatMap((place) => targets.map((target) => ({ place, aim: wayTo(target, place), power }))),
    );
}

/** Tries some shots at the other player's discs in its head, takes the best, and then misses a little. */
export function chooseFlick(
    state: CrokinoleState,
    rules: CrokinoleRules,
    level: MatchLevel,
    randomInt: RandomInt,
): DiscFlick {
    const { tries, aim: aimMiss, power: powerMiss } = SKILL[level];
    const all = candidates(state);
    // Spread over all there are, so that every start and every target gets a chance.
    const step = Math.max(1, all.length / tries);
    const tried = Array.from({ length: Math.min(tries, all.length) }, (_, index) => all[Math.floor(index * step)]);
    const best = tried.reduce(
        (top, flick) => {
            const worth = worthOf(state, rules, flick);
            return worth > top.worth ? { flick, worth } : top;
        },
        { flick: all[0], worth: Number.NEGATIVE_INFINITY },
    ).flick;
    const off = ((randomInt(2_001) - 1_000) / 1_000) * aimMiss;
    const { x, z } = best.aim;
    return {
        place: best.place,
        aim: { x: x - z * off, z: z + x * off },
        power: Math.min(100, Math.max(1, best.power + randomInt(2 * powerMiss + 1) - powerMiss)),
    };
}
