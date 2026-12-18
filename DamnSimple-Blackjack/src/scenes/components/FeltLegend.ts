import { DEFAULT_RULES_CONFIG, RulesConfig } from "../../game/rules/RulesConfig";

export interface FeltLegend {
    readonly payout: string;
    readonly dealerRule: string;
    readonly insurance: string;
}

const MAX_RATIO_DENOMINATOR = 10;
const RATIO_EPSILON = 1e-9;

/** Builds the printed table legend from the active rules. */
export function buildFeltLegend(rules: RulesConfig = DEFAULT_RULES_CONFIG): FeltLegend {
    const dealerRule = rules.DEALER_HITS_SOFT_17
        ? `DEALER MUST HIT SOFT ${rules.DEALER_STAND_SCORE}`
        : `DEALER MUST DRAW TO ${rules.DEALER_STAND_SCORE - 1} AND STAND ON ALL ${rules.DEALER_STAND_SCORE}s`;

    return {
        payout: `BLACKJACK PAYS ${formatRatio(rules.BLACKJACK_PAYOUT_RATIO)}`,
        dealerRule,
        insurance: `INSURANCE PAYS ${formatRatio(rules.INSURANCE_PAYOUT_RATIO)}`,
    };
}

function formatRatio(ratio: number): string {
    for (let denominator = 1; denominator <= MAX_RATIO_DENOMINATOR; denominator++) {
        const numerator = ratio * denominator;
        if (Math.abs(numerator - Math.round(numerator)) < RATIO_EPSILON) {
            return `${Math.round(numerator)} TO ${denominator}`;
        }
    }
    return `${Number(ratio.toFixed(2))} TO 1`;
}
