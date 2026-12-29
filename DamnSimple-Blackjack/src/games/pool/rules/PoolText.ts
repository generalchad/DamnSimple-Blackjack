import { nameOfPocket } from "./PoolPockets";
import type { PoolRules } from "./PoolRules";
import { BallGroup, ballsLeft, EIGHT, groupOf, isOnEight, PoolFoul, PoolState } from "./PoolState";

const EIGHT_BALL: readonly string[] = [
    "One player pots the solids, 1 to 7, and the other the stripes, 9 to 15. The first ball potted after the break decides who has which.",
    "Pot a ball of your own and you play again. Miss, and it is the other player's turn.",
    "Hit one of your own balls first. After that, a ball has to go down or something has to reach a cushion.",
    "Once your balls are gone, pot the eight to win. Pot it too early, or on a foul, and you lose.",
];
const NINE_BALL: readonly string[] = [
    "Balls 1 to 9 are on the table. Always hit the lowest one first. Any ball may then go down.",
    "Pot any ball and you play again. Whoever pots the nine wins, even early on.",
    "After the first hit, a ball has to go down or something has to reach a cushion.",
];
const BLACKBALL: readonly string[] = [
    "One player pots the reds and the other the yellows. The first ball potted after the break decides who has which.",
    "Pot a ball of your own and you play again. Miss, and it is the other player's turn.",
    "Hit one of your own balls first. After that, a ball has to go down or something has to reach a cushion.",
    "After a foul, the other player gets a free shot at any ball, and then their turn.",
    "Once your balls are gone, pot the black to win. Pot it too early, or on a foul, and you lose.",
];

/** How the game is played under these rules, a rule to a line. */
export function describePool({ game, lastBall, cueBall, threeFouls }: PoolRules): readonly string[] {
    const call = lastBall === "called" ? ["Say which pocket the last ball goes into before you shoot at it."] : [];
    const place =
        cueBall === "anywhere"
            ? "After a foul, the other player puts the cue ball anywhere on the table."
            : "After a foul, the other player puts the cue ball behind the line.";
    const controls =
        "Walk round the table and look at the cue ball, then lean in. Drag to aim, pull the cue back and push it through. The faster you push, the harder you hit. Tap the white ball at the side to spin the shot.";
    switch (game) {
        case "eight-ball":
            return [...EIGHT_BALL, ...call, place, controls];
        case "nine-ball":
            return [...NINE_BALL, place, ...(threeFouls ? ["Three fouls in a row lose the frame."] : []), controls];
        case "blackball":
            return [...BLACKBALL, ...call, controls];
    }
}

const FOULS: Readonly<Record<PoolFoul, string>> = {
    scratch: "The cue ball went down",
    "no-hit": "No ball was hit",
    "wrong-ball": "The wrong ball was hit first",
    "no-cushion": "Nothing reached a cushion",
    "weak-break": "The break was too weak",
    "other-group": "Only the other player's ball went down",
};

/** What the last shot did, which decides whose turn it is now. Null before the first shot. */
export function describeLastShot({ lastShot }: PoolState, names: readonly string[], rules: PoolRules): string | null {
    if (lastShot === null) {
        return null;
    }
    const { player, foul } = lastShot;
    if (foul !== null) {
        return `Foul: ${FOULS[foul]}`;
    }
    const balls = lastShot.potted.map(({ ball }) => ball).sort((a, b) => a - b);
    return balls.length === 0 ? "Nothing went down" : `${names[player]} potted ${nameBalls(balls, rules)}`;
}

function nameBalls(balls: readonly number[], { game }: PoolRules): string {
    if (game !== "blackball") {
        return `the ${listOf(balls.map(String))}`;
    }
    const count = (group: BallGroup, one: string): string[] => {
        const size = balls.filter((ball) => groupOf(ball) === group).length;
        return size === 0 ? [] : [size === 1 ? `a ${one}` : `${size} ${one}s`];
    };
    return listOf([
        ...count("low", "red"),
        ...count("high", "yellow"),
        ...(balls.includes(EIGHT) ? ["the black"] : []),
    ]);
}

function listOf(names: readonly string[]): string {
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** What a player has to pot, and how much of it is left. */
export function describeStanding(state: PoolState, player: number, { game }: PoolRules): string {
    const left = ballsLeft(state.balls);
    if (game === "nine-ball") {
        const fouls = state.foulsInRow[player];
        return fouls > 0
            ? `${fouls} foul${fouls === 1 ? "" : "s"}`
            : state.player === player
              ? `On the ${left[0]}`
              : "—";
    }
    const group = state.groups[player];
    if (group === null) {
        return "Open table";
    }
    const isBritish = game === "blackball";
    if (isOnEight(state, player, state.balls)) {
        return isBritish ? "On the black" : "On the eight";
    }
    const names = isBritish ? { low: "Reds", high: "Yellows" } : { low: "Solids", high: "Stripes" };
    return `${names[group]} · ${left.filter((ball) => ball !== EIGHT && groupOf(ball) === group).length}`;
}

/** What the player has to do before they shoot, if it is not plain. */
export function describeTask(state: PoolState, mustChoosePocket: boolean, pocket: number | null): string | null {
    if (mustChoosePocket) {
        return pocket === null ? "Tap a pocket for the last ball" : `Last ball: ${nameOfPocket(pocket)}`;
    }
    if (state.isBreak) {
        return "Your break";
    }
    if (state.isFreeShot) {
        return "Free shot. Drag the cue ball to move it";
    }
    if (state.cueBall !== "none") {
        return "Your turn. Drag the cue ball to move it";
    }
    return state.lastShot?.player === state.player ? "Shoot again" : null;
}
