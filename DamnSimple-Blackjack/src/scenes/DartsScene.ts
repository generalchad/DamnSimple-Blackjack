import { DARTS_ENGINE, DartsMove, DartsState } from "../games/darts/rules/DartsEngine";
import type { DartsRules } from "../games/darts/rules/DartsRules";
import { describeDarts, describeVisit } from "../games/darts/rules/DartsText";
import type { GamePlace } from "../games/GameFiles";
import { DartsBoard } from "./darts/DartsBoard";
import type { MatchGame } from "./matches/MatchBoard";
import { MatchScene } from "./matches/MatchScene";
import type { StationScene } from "./StationScene";

const DARTS: MatchGame<DartsState, DartsMove, DartsRules> = {
    kind: "darts",
    engine: DARTS_ENGINE,
    describeRules: describeDarts,
    describeMove: (state, players) =>
        describeVisit(
            state,
            players.map(({ name }) => name),
        ),
    scoreOf: ({ left }, player) => String(left[player]),
    createBoard: (kit, hooks) => new DartsBoard(kit, hooks),
};

/** Darts for two to four, against the computer or others online. */
export function openDarts(place: GamePlace): StationScene {
    return new MatchScene(DARTS, place);
}
