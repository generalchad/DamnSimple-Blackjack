import { areSameRules, readRules, RuleList, standardRules, versionRules, versionWith } from "../RuleOptions";

interface TeaRules {
    readonly milk: "first" | "last";
    readonly sugars: 0 | 1 | 2;
    readonly biscuit: boolean;
}

const TEA: RuleList<TeaRules> = {
    options: {
        milk: {
            name: "Milk",
            description: "When the milk goes in.",
            standard: "last",
            choices: [
                { value: "first", name: "First" },
                { value: "last", name: "Last" },
            ],
        },
        sugars: {
            name: "Sugars",
            description: "How many lumps.",
            standard: 1,
            choices: ([0, 1, 2] as const).map((n) => ({ value: n, name: `${n}` })),
        },
        biscuit: {
            name: "Biscuit",
            description: "Whether one comes with it.",
            standard: true,
            choices: [
                { value: true, name: "Yes" },
                { value: false, name: "No" },
            ],
        },
    },
    versions: [{ id: "plain", name: "Plain", rules: { sugars: 0, biscuit: false } }],
};
const STANDARD: TeaRules = { milk: "last", sugars: 1, biscuit: true };

describe("rule options", () => {
    it("reads each choice, and the standard one for anything missing or unknown", () => {
        const chosen: TeaRules = { milk: "first", sugars: 0, biscuit: false };
        expect(readRules(TEA, chosen)).toEqual(chosen);
        expect(readRules(TEA, { milk: "sideways", sugars: "0", biscuit: false, lemon: true })).toEqual({
            ...STANDARD,
            biscuit: false,
        });
        for (const broken of [null, undefined, 7, "first", ["first"]]) {
            expect(readRules(TEA, broken)).toEqual(STANDARD);
        }
        expect(standardRules(TEA)).toEqual(STANDARD);
    });

    it("fills a named version up with standard choices", () => {
        expect(versionRules(TEA, TEA.versions[0])).toEqual({ milk: "last", sugars: 0, biscuit: false });
    });

    it("names the version that rules belong to, if they are not a mix", () => {
        expect(versionWith(TEA, { milk: "last", sugars: 0, biscuit: false })?.id).toBe("plain");
        expect(versionWith(TEA, { milk: "first", sugars: 0, biscuit: false })).toBeNull();
        expect(versionWith(TEA, STANDARD)).toBeNull();
    });

    it("tells rules apart", () => {
        expect(areSameRules(TEA, STANDARD, { ...STANDARD })).toBe(true);
        expect(areSameRules(TEA, STANDARD, { ...STANDARD, sugars: 2 })).toBe(false);
    });
});
