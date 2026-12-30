import { standardRules } from "../../../../core/RuleOptions";
import { middleOf } from "../DartBoard";
import { DARTS_ENGINE } from "../DartsEngine";
import { describeDartsTask } from "../DartsText";

const START = DARTS_ENGINE.newMatch(standardRules(DARTS_ENGINE.ruleList), 2, 0, () => 0);

describe("what a darts player has to do", () => {
    it("is to walk to the line, whatever they know", () => {
        expect(describeDartsTask(START, false, true)).toBe("Your turn. Walk to the line");
    });

    it("is to flick, until they have thrown once", () => {
        expect(describeDartsTask(START, true, false)).toBe("Hold to aim, then flick up to throw");
    });

    it("then says what the last dart hit and which one is next", () => {
        expect(describeDartsTask(START, true, true)).toBe("Your turn. Dart 1 of 3");
        const after = { ...START, thrown: 1, darts: [middleOf(20, 3)] };
        expect(describeDartsTask(after, true, true)).toBe("Treble 20. Dart 2 of 3");
    });
});
