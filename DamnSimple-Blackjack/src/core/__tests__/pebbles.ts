import type { MatchEngine } from "../Match";
import { isRecord } from "../../utils/isRecord";

export interface PebbleRules {
    readonly pile: number;
}

export interface PebbleState {
    readonly left: number;
    readonly playerCount: number;
    readonly player: number;
    readonly winner: number | null;
}

export interface PebbleMove {
    readonly take: number;
}

export const PEBBLES_SHOWN_MS = 1_000;

/** The smallest match there is, for tests of what every match shares: take one to three pebbles, and the last wins. */
export const PEBBLES: MatchEngine<PebbleState, PebbleMove, PebbleRules> = {
    id: "pebbles",
    ruleList: {
        options: {
            pile: {
                name: "Pile",
                description: "How many pebbles there are.",
                standard: 10,
                choices: [
                    { value: 10, name: "Ten" },
                    { value: 5, name: "Five" },
                ],
            },
        },
        versions: [],
    },
    fewestPlayers: 2,
    mostPlayers: 3,
    moveMs: 20_000,
    computerMs: 900,
    newMatch: ({ pile }, playerCount, player) => ({ left: pile, playerCount, player, winner: null }),
    turnOf: ({ player, winner }) => (winner === null ? player : null),
    winnerOf: ({ winner }) => winner,
    readMove: (value) => (isRecord(value) && Number.isInteger(value.take) ? { take: value.take as number } : null),
    play: (state, { take }) => {
        const { left, playerCount, player } = state;
        if (take < 1 || take > Math.min(3, left)) {
            return null;
        }
        const winner = take === left ? player : null;
        const next = { ...state, left: left - take, player: (player + 1) % playerCount, winner };
        return { state: next, showMs: PEBBLES_SHOWN_MS };
    },
    chooseMove: ({ left }, _rules, level) => ({ take: level === "hard" ? Math.max(1, left % 4) : 1 }),
    readMatch: (saved, _rules, playerCount) =>
        isRecord(saved) && saved.playerCount === playerCount && typeof saved.left === "number"
            ? (saved as unknown as PebbleState)
            : null,
};
