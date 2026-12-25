import { describeHouseRules, formatOdds } from "../HouseRulesText";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../RulesConfig";

describe("formatOdds", () => {
    it.each([
        [1.5, "3:2"],
        [1.2, "6:5"],
        [1, "1:1"],
        [2, "2:1"],
        [0.95, "0.95:1"],
    ])("writes %p as %p", (ratio, odds) => {
        expect(formatOdds(ratio)).toBe(odds);
    });
});

describe("describeHouseRules", () => {
    const text = (changes: Partial<RulesConfig> = {}): string =>
        describeHouseRules({ ...DEFAULT_RULES_CONFIG, ...changes }).join(" ");

    it("says what the table plays by", () => {
        expect(describeHouseRules(DEFAULT_RULES_CONFIG)).toEqual([
            "Blackjack pays 3:2. The dealer stands on soft 17.",
            "Double on any two cards, also after a split.",
            "Split pairs, up to 4 hands. Split Aces get one card each, cannot be split again, and pay 1:1 on 21.",
            "Insurance costs half your bet and pays 2:1.",
            "The dealer does not peek, so a double or split can lose every bet.",
        ]);
    });

    it("changes with every rule", () => {
        const others: RulesConfig = {
            DEALER_STAND_SCORE: 16,
            DEALER_HITS_SOFT_17: true,
            BLACKJACK_PAYOUT_RATIO: 1.2,
            SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: 1.5,
            ALLOW_DOUBLE_AFTER_SPLIT: false,
            ALLOW_RESPLIT_ACES: true,
            MAX_SPLIT_HANDS: 3,
            INSURANCE_BET_RATIO: 0.25,
            INSURANCE_PAYOUT_RATIO: 3,
        };
        const texts = (Object.keys(others) as (keyof RulesConfig)[]).map((rule) => text({ [rule]: others[rule] }));
        expect(new Set([text(), ...texts]).size).toBe(texts.length + 1);
    });
});
