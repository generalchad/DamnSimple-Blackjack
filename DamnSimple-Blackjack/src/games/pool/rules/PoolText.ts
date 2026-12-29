import { nameOfPocket } from "./PoolPockets";
import type { PoolRules } from "./PoolRules";
import { raiseOf } from "./PoolShot";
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

const CALLS: Readonly<Record<PoolRules["calls"], readonly string[]>> = {
    last: ["Say which pocket the last ball goes into before you shoot at it."],
    every: [
        "Say which ball you pot, and in which pocket, before every shot but the break. If it does not go there, it is the other player's turn, and whatever went down stays down.",
    ],
    none: [],
};

/** How the game is played under these rules, a rule to a line. */
export function describePool({ game, calls, cueBall, threeFouls }: PoolRules): readonly string[] {
    const call = game === "nine-ball" && calls === "last" ? [] : CALLS[calls];
    const place =
        cueBall === "anywhere"
            ? "After a foul, the other player puts the cue ball anywhere on the table."
            : "After a foul, the other player puts the cue ball behind the line.";
    const controls =
        "Walk round the table and look at the cue ball, then lean in. Drag to aim, pull the cue back and push it through. The faster you push, the harder you hit. Drag the dot on the white ball at the side to spin the shot: down makes the ball come back, up makes it roll on, and the sides turn it off the cushions. Raise the cue with the slider beside it, or with E and F, and the ball hops: hit hard to jump over another ball. A ball that leaves the table is a foul.";
    switch (game) {
        case "eight-ball":
            return [...EIGHT_BALL, ...call, place, controls];
        case "nine-ball":
            return [
                ...NINE_BALL,
                ...call,
                place,
                ...(threeFouls ? ["Three fouls in a row lose the frame."] : []),
                controls,
            ];
        case "blackball":
            return [...BLACKBALL, ...call, controls];
    }
}

const FOULS: Readonly<Record<PoolFoul, string>> = {
    scratch: "The cue ball went down",
    "no-hit": "No ball was hit",
    "off-table": "A ball left the table",
    jump: "The cue ball jumped over a ball",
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
    const { player, foul, isUncalled } = lastShot;
    if (foul !== null) {
        return `Foul: ${FOULS[foul]}`;
    }
    const balls = lastShot.potted.map(({ ball }) => ball).sort((a, b) => a - b);
    if (balls.length === 0) {
        return "Nothing went down";
    }
    return `${names[player]} potted ${nameBalls(balls, rules)}${isUncalled ? ", but not as called" : ""}`;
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

function nameCalled(ball: number, { game }: PoolRules): string {
    if (game !== "blackball") {
        return `the ${ball}`;
    }
    return ball === EIGHT ? "the black" : `the ringed ${groupOf(ball) === "low" ? "red" : "yellow"}`;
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

/** Where the cue strikes and at which angle, and what the ball does then, in a line each. */
export function describeSpin(right: number, up: number, raise: number): readonly [string, string] {
    const isRaised = raise > 0;
    const height = up > 0 ? "Follow" : up < 0 ? "Draw" : null;
    const side = right > 0 ? "right" : right < 0 ? "left" : null;
    const name = height === null ? `Side, ${side}` : side === null ? height : `${height}, ${side}`;
    const spin = right === 0 && up === 0 ? "No spin" : name;
    const angle = isRaised ? ` · cue at ${raiseOf(raise).degrees}°` : "";
    return [`${spin}${angle}`, isRaised ? describeHop(side, up) : describeRoll(side, up)];
}

function describeRoll(side: string | null, up: number): string {
    if (up !== 0) {
        return up > 0 ? "Rolls on after the hit" : "Comes back after the hit";
    }
    return side === null ? "Drag the dot to add some" : "Turns off the cushions";
}

function describeHop(side: string | null, up: number): string {
    if (side !== null) {
        return `Hops and curves ${side}`;
    }
    return up === 0 ? "Hops. Hit hard to jump" : up > 0 ? "Hops, then rolls on" : "Hops, then comes back";
}

/**
 * What the player has to do before they shoot, if it is not plain.
 * @param call What they have called so far, or null when the rules ask for no call.
 */
export function describeTask(
    state: PoolState,
    rules: PoolRules,
    call: { readonly ball: number | null; readonly pocket: number | null } | null,
): string | null {
    if (call !== null) {
        const { ball, pocket } = call;
        if (ball === null) {
            return state.cueBall === "none"
                ? "Call your shot: tap a ball, then a pocket"
                : "Drag the cue ball to move it, then tap a ball and a pocket";
        }
        const name = nameCalled(ball, rules);
        return pocket === null ? `Tap a pocket for ${name}` : `Calling ${name}, ${nameOfPocket(pocket)}`;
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
