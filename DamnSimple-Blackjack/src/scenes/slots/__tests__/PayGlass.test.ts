import { CLASSIC_SLOT, VIDEO_SLOT } from "../../../games/slots/rules/SlotMachines";
import { payEntries, payGlassNote } from "../PayGlass";

describe("the glass that shows what a machine pays", () => {
    it.each([CLASSIC_SLOT, VIDEO_SLOT])("has every win of $name, and no other", (machine) => {
        const rules = [...machine.lineWins.map(({ pays }) => pays), ...(machine.scatter ? [machine.scatter.pays] : [])];
        const wanted = rules.flatMap((pays) => Object.entries(pays).map(([count, times]) => `${count}: ${times}`));
        const shown = payEntries(machine).flatMap(({ pays }) =>
            pays.map(({ count, multiple }) => `${count}: ${multiple}`),
        );
        expect(shown.sort()).toEqual(wanted.sort());
    });

    it("shows a win on three reels with the symbols themselves", () => {
        const entries = payEntries(CLASSIC_SLOT);
        const symbolsFor = (multiple: number) => entries.find(({ pays }) => pays[0].multiple === multiple)?.symbols;
        expect(symbolsFor(1000)).toEqual(["atom", "atom", "atom"]);
        expect(symbolsFor(50)).toEqual(["bar3", "bar3", "bar3"]);
        expect(symbolsFor(3)).toEqual(["bar1", "bar2", "bar3"]);
        expect(symbolsFor(5)).toEqual(["cherry", "cherry"]);
    });

    it("says in the small print what else there is to know", () => {
        expect(payGlassNote(CLASSIC_SLOT)).toBe(
            "Middle line pays, times your bet  •  Atom is wild, but not for cherry",
        );
        expect(payGlassNote(VIDEO_SLOT)).toBe(
            "20 lines, times your bet per line  •  Atom is wild  •  Starburst pays anywhere, times your whole bet",
        );
    });
});
