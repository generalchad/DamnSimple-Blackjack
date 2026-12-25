import { formatOdds } from "../../game/rules/HouseRulesText";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../../game/rules/RulesConfig";

export interface FeltLegend {
    readonly payout: string;
    readonly dealerRule: string;
    readonly insurance: string;
}

/** Builds the printed table legend from the active rules. */
export function buildFeltLegend(rules: RulesConfig = DEFAULT_RULES_CONFIG): FeltLegend {
    const dealerRule = rules.DEALER_HITS_SOFT_17
        ? `DEALER MUST HIT SOFT ${rules.DEALER_STAND_SCORE}`
        : `DEALER MUST DRAW TO ${rules.DEALER_STAND_SCORE - 1} AND STAND ON ALL ${rules.DEALER_STAND_SCORE}s`;

    return {
        payout: `BLACKJACK PAYS ${formatOdds(rules.BLACKJACK_PAYOUT_RATIO, " TO ")}`,
        dealerRule,
        insurance: `INSURANCE PAYS ${formatOdds(rules.INSURANCE_PAYOUT_RATIO, " TO ")}`,
    };
}
