import type { GamePlace } from "../games/GameFiles";
import { POOL_ENGINE } from "../games/pool/rules/PoolEngine";
import type { PoolRules } from "../games/pool/rules/PoolRules";
import type { PoolMove, PoolState } from "../games/pool/rules/PoolState";
import { describeLastShot, describePool, describeStanding } from "../games/pool/rules/PoolText";
import type { MatchGame } from "./matches/MatchBoard";
import { MatchScene } from "./matches/MatchScene";
import { PoolBoard } from "./pool/PoolBoard";
import type { StationScene } from "./StationScene";

const POOL: MatchGame<PoolState, PoolMove, PoolRules> = {
    kind: "pool",
    engine: POOL_ENGINE,
    describeRules: describePool,
    describeMove: (state, players, rules) =>
        describeLastShot(
            state,
            players.map(({ name }) => name),
            rules,
        ),
    scoreOf: describeStanding,
    createBoard: (kit, hooks) => new PoolBoard(kit, hooks),
};

/** Eight-ball, nine-ball or blackball, against the computer or somebody online. */
export function openPool(place: GamePlace): StationScene {
    return new MatchScene(POOL, place);
}
