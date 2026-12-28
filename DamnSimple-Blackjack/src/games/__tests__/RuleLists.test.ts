import { areSameRules, readRules, RuleList, RuleSet } from "../../core/RuleOptions";
import { BACCARAT_RULES } from "../baccarat/rules/BaccaratBets";
import { CRAPS_RULES } from "../craps/rules/CrapsRules";

function check<Rules extends RuleSet<Rules>>(list: RuleList<Rules>): void {
    for (const { name, description, standard, choices } of Object.values<RuleList<Rules>["options"][keyof Rules]>(
        list.options,
    )) {
        const values = choices.map(({ value }) => value);
        expect(name).not.toBe("");
        expect(description).toMatch(/\.$/);
        expect(values).toContain(standard);
        expect(values.length).toBeGreaterThan(1);
        expect(new Set(values).size).toBe(values.length);
        expect(new Set(choices.map((choice) => choice.name)).size).toBe(values.length);
    }
    const versions = list.versions.map(({ rules }) => readRules(list, rules));
    // A choice that is not on the list would silently read as the standard one.
    versions.forEach((rules, index) => expect(rules).toMatchObject(list.versions[index].rules));
    versions.forEach((rules, index) =>
        versions.slice(index + 1).forEach((other) => expect(areSameRules(list, rules, other)).toBe(false)),
    );
    expect(new Set(list.versions.map(({ id }) => id)).size).toBe(versions.length);
}

describe("the rules players can change", () => {
    it("lists sound choices, and named versions that differ, for Baccarat", () => check(BACCARAT_RULES));
    it("lists sound choices, and named versions that differ, for Craps", () => check(CRAPS_RULES));
});
