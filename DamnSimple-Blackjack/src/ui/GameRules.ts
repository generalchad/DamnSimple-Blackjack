import type { StationKindId } from "../casino/floor/StationKinds";
import { describeHouseRules } from "../game/rules/HouseRulesText";
import { DEFAULT_RULES_CONFIG } from "../game/rules/RulesConfig";
import type { Odds } from "../core/Money";
import { readRules } from "../core/RuleOptions";
import { PAIR_ODDS, TIE_ODDS } from "../games/baccarat/rules/BaccaratBets";
import { CRAPS_RULES } from "../games/craps/rules/CrapsRules";
import { describeCraps } from "../games/craps/rules/CrapsText";
import { CROKINOLE_RULES } from "../games/crokinole/rules/CrokinoleRules";
import { describeCrokinole } from "../games/crokinole/rules/CrokinoleText";
import { DARTS_RULES } from "../games/darts/rules/DartsRules";
import { describeDarts } from "../games/darts/rules/DartsText";
import { POOL_RULES } from "../games/pool/rules/PoolRules";
import { describePool } from "../games/pool/rules/PoolText";
import { DEFAULT_COMMISSION_PERCENT } from "../games/dice/rules/ChoHan";
import { CLASSIC_SLOT, SlotMachine, TOUCH_SLOT, VIDEO_SLOT } from "../games/slots/rules/SlotMachines";

/** The stations that are games. The Concierge is a desk. */
type GameId = Exclude<StationKindId, "concierge">;

/** How each game is played, a step or a rule to a line. Some games have rules that their player can change. */
const GAME_RULES: Readonly<Record<GameId, readonly string[] | ((saved: unknown) => readonly string[])>> = {
    blackjack: [
        "Place a bet. You and the dealer get two cards each, and one of the dealer's stays face down.",
        "Picture cards count 10, and an Ace counts 1 or 11. Hit to take another card, or Stand to stop.",
        "You win if you end closer to 21 than the dealer. Going over 21 loses at once. A tie returns your bet.",
        ...describeHouseRules(DEFAULT_RULES_CONFIG),
    ],
    baccarat: [
        "Bet on Player, Banker or Tie. Two hands are dealt, and anyone may bet on either.",
        "An Ace counts 1, and tens and picture cards count 0. Only the last digit of a total matters, so 7 and 8 make 5.",
        "Fixed rules say when a hand takes a third card. Nobody has to choose.",
        `The hand closer to 9 wins. Player pays 1:1, Banker pays 1:1 less a 5% commission, and Tie pays ${describeOdds(TIE_ODDS)}.`,
        "On a tie, bets on Player and Banker come back.",
        `Player Pair and Banker Pair each pay ${describeOdds(PAIR_ODDS)} when that hand's first two cards have the same rank.`,
    ],
    craps: (saved) => describeCraps(readRules(CRAPS_RULES, saved)),
    "sic-bo": [
        "Place your bets on the board. Then three dice are shaken.",
        "Small wins on a total up to 10, and Big on 11 or more. Both pay 1:1, and both lose if all three dice match.",
        "You can also bet on an exact total, one number, a pair or three of a kind.",
        "The harder a bet is to hit, the more it pays, up to 150:1.",
    ],
    "cho-han": [
        "Two dice are shaken under a cup.",
        "Bet on Cho, an even total, or Han, an odd one.",
        `The cup is lifted. A right call pays 1:1, less a ${DEFAULT_COMMISSION_PERCENT}% commission.`,
    ],
    holdem: [
        "Everyone gets two cards that only they can see. Five more are dealt face up for all to share.",
        "There is a round of betting after your two cards, and again after three, four and five shared cards.",
        "On your turn you can check or bet. If someone has bet, you can call, raise or fold.",
        "The last player left takes the pot. If more are left at the end, the best five cards out of seven win it.",
    ],
    "slots-classic": [
        stakeRule(CLASSIC_SLOT, "Then pull the handle."),
        "You win when three symbols match on the middle line. Any three bars win a little too.",
        "The atom stands in for any symbol but the cherry, and three atoms pay the most.",
        "Cherries pay from the first reel, even one on its own.",
    ],
    "slots-video": [
        stakeRule(VIDEO_SLOT, "Then pull the handle."),
        `Every spin plays all ${VIDEO_SLOT.lines.length} lines and shares your stake between them.`,
        "You win when three or more symbols match along a line from the left. The atom stands in for any symbol but the starburst.",
        "Three or more starbursts pay wherever they land.",
    ],
    "slots-touch": [
        stakeRule(TOUCH_SLOT, "Then press the lit button."),
        `Every spin plays all ${TOUCH_SLOT.lines.length} lines and shares your stake between them.`,
        "You win when three or more symbols match along a line from the left. The orbit, on the three middle reels, stands in for any symbol but the moon.",
        `Moons pay wherever they land. ${describeFreeSpins(TOUCH_SLOT)}`,
        "Free spins cost nothing and play by themselves, one after another. If you leave, they wait for you.",
    ],
    pool: (saved) => describePool(readRules(POOL_RULES, saved)),
    darts: (saved) => describeDarts(readRules(DARTS_RULES, saved)),
    crokinole: (saved) => describeCrokinole(readRules(CROKINOLE_RULES, saved)),
    carrom: [
        "Two players take turns to flick a striker from their own side of the board.",
        "One pockets the white men and the other the black. Pocket one of yours and you shoot again.",
        "The red queen counts only if you pocket one of your own men right after it.",
        "The first to pocket all of their own men wins the board.",
    ],
    go: [
        "Two players take turns to place a stone where two lines cross. Black goes first.",
        "Stones that are surrounded on every side are taken off the board.",
        "You may not bring the board back to how it was a move ago.",
        "When both pass, the player who holds the larger part of the board wins.",
    ],
};

/**
 * How a station's game is played, or null for a station that is not a game.
 * @param saved The rules that the player chose for it, as they were saved. Without any, the standard ones count.
 */
export function gameRules(kind: StationKindId, saved: unknown = null): readonly string[] | null {
    if (kind === "concierge") {
        return null;
    }
    const rules = GAME_RULES[kind];
    return typeof rules === "function" ? rules(saved) : rules;
}

function describeOdds({ pays, per }: Odds): string {
    return `${pays}:${per}`;
}

function stakeRule({ mostStakeChips }: SlotMachine, whatNext: string): string {
    return `Stake 1 to ${mostStakeChips} chips. A left click on a chip of the machine adds it, and a right click or a long press takes it back. ${whatNext}`;
}

function describeFreeSpins({ freeSpins }: SlotMachine): string {
    if (freeSpins === null) {
        return "";
    }
    const { awards, multiplier } = freeSpins;
    return `Three, four or five of them also win ${awards[3]}, ${awards[4]} or ${awards[5]} free spins, which pay ${multiplier} times as much.`;
}
