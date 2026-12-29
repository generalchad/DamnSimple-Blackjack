import { CROKINOLE_ENGINE, CrokinoleMove, CrokinoleState } from "../games/crokinole/rules/CrokinoleEngine";
import type { CrokinoleRules } from "../games/crokinole/rules/CrokinoleRules";
import { describeCrokinole, describeFlick, describePoints } from "../games/crokinole/rules/CrokinoleText";
import type { GamePlace } from "../games/GameFiles";
import { CrokinoleTable } from "./crokinole/CrokinoleTable";
import type { MatchGame } from "./matches/MatchBoard";
import { MatchScene } from "./matches/MatchScene";
import type { StationScene } from "./StationScene";

const CROKINOLE: MatchGame<CrokinoleState, CrokinoleMove, CrokinoleRules> = {
    kind: "crokinole",
    engine: CROKINOLE_ENGINE,
    describeRules: describeCrokinole,
    describeMove: (state, players) =>
        describeFlick(
            state,
            players.map(({ name }) => name),
        ),
    scoreOf: describePoints,
    createBoard: (kit, hooks) => new CrokinoleTable(kit, hooks),
};

/** Crokinole for two, against the computer or somebody online. */
export function openCrokinole(place: GamePlace): StationScene {
    return new MatchScene(CROKINOLE, place);
}
