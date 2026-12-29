import type { MatchEngine, MatchLevel } from "../../core/Match";
import type { RuleSet } from "../../core/RuleOptions";
import { seededRandom } from "./seededRandom";

/**
 * Lets the computer play a match against itself to its end. Every move has to be legal and survive the way over the
 * wire, and every state the way into a save and back.
 */
export function playMatch<State extends object, Move extends object, Rules extends RuleSet<Rules>>(
    engine: MatchEngine<State, Move, Rules>,
    rules: Rules,
    levels: readonly MatchLevel[],
    seed: number,
    mostMoves: number,
): { state: State; moves: number } {
    const randomInt = seededRandom(seed);
    const copy = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
    let state = engine.newMatch(rules, levels.length, 0, randomInt);
    let moves = 0;
    for (let turn = engine.turnOf(state); turn !== null; turn = engine.turnOf(state)) {
        const move = engine.chooseMove(state, rules, levels[turn], randomInt);
        expect(engine.readMove(copy(move))).toEqual(move);
        const step = engine.play(state, move, rules, randomInt);
        expect(step).not.toBeNull();
        ({ state } = step!);
        expect(step!.showMs).toBeGreaterThan(0);
        expect(engine.readMatch(copy(state), rules, levels.length)).toEqual(state);
        expect(++moves).toBeLessThan(mostMoves);
    }
    return { state, moves };
}
