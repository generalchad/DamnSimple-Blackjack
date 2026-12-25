import { RulesConfig } from "./RulesConfig";

const MAX_RATIO_DENOMINATOR = 10;
const RATIO_EPSILON = 1e-9;

/** Writes winnings per unit staked as odds in whole numbers, such as `3:2` for 1.5. */
export function formatOdds(ratio: number, separator = ":"): string {
    for (let denominator = 1; denominator <= MAX_RATIO_DENOMINATOR; denominator++) {
        const numerator = ratio * denominator;
        if (Math.abs(numerator - Math.round(numerator)) < RATIO_EPSILON) {
            return `${Math.round(numerator)}${separator}${denominator}`;
        }
    }
    return `${Number(ratio.toFixed(2))}${separator}1`;
}

/** The house rules in plain words, one rule or two to a line. */
export function describeHouseRules(rules: RulesConfig): string[] {
    const dealer = rules.DEALER_HITS_SOFT_17 ? "hits" : "stands on";
    const double = rules.ALLOW_DOUBLE_AFTER_SPLIT ? "also after a split" : "but not after a split";
    const resplit = rules.ALLOW_RESPLIT_ACES ? "can be split again" : "cannot be split again";
    const insuranceCost = rules.INSURANCE_BET_RATIO === 0.5 ? "half" : `${rules.INSURANCE_BET_RATIO} times`;
    return [
        `Blackjack pays ${formatOdds(rules.BLACKJACK_PAYOUT_RATIO)}. The dealer ${dealer} soft ${rules.DEALER_STAND_SCORE}.`,
        `Double on any two cards, ${double}.`,
        `Split pairs, up to ${rules.MAX_SPLIT_HANDS} hands. Split Aces get one card each,` +
            ` ${resplit}, and pay ${formatOdds(rules.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO)} on 21.`,
        `Insurance costs ${insuranceCost} your bet and pays ${formatOdds(rules.INSURANCE_PAYOUT_RATIO)}.`,
        "The dealer does not peek, so a double or split can lose every bet.",
    ];
}
