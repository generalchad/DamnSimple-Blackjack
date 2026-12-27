import { sumOf } from "../core/dice/Dice";
import { CRAPS_ENGINE } from "../games/craps/rules/CrapsEngine";
import { createSharedBetTableGame } from "./SharedBetTableGame";

/** Time for the dice to fly, bounce and be read. */
const THROW_DISPLAY_MS = 4_000;

/** Craps for several players. The shooter keeps the dice until a seven ends a point. */
export const CRAPS_TABLE_GAME = createSharedBetTableGame({
    engine: CRAPS_ENGINE,
    roundDisplayMs: THROW_DISPLAY_MS,
    toPublic: (state) => state,
    turns: {
        needsOwnBet: ({ point }) => point === null,
        isTurnOver: ({ lastRound }) => lastRound !== null && lastRound.point !== null && sumOf(lastRound.dice) === 7,
    },
});
