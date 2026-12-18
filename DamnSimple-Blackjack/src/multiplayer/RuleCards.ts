// src/multiplayer/RuleCards.ts
import { Card } from "../game/Card";
import { InternalCard } from "./TableTypes";

/** Converts a table card to the `Card` the rule modules evaluate, keeping its face state. */
export function toRuleCard(card: InternalCard): Card {
    const ruleCard = new Card(card.suit, card.rank);
    ruleCard.setFaceUp(card.faceUp);
    return ruleCard;
}

/** Converts table cards to rule cards in the same order. */
export function toRuleCards(cards: readonly InternalCard[]): Card[] {
    return cards.map((card) => toRuleCard(card));
}
