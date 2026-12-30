import { STATION_KINDS, StationKindId } from "../../casino/floor/StationKinds";
import { describeHouseRules } from "../../game/rules/HouseRulesText";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { DEFAULT_BACCARAT_RULES, settleBets } from "../../games/baccarat/rules/BaccaratBets";
import { DIE_FACES, DieFace } from "../../core/dice/Dice";
import { DEFAULT_CRAPS_RULES } from "../../games/craps/rules/CrapsRules";
import { describeCraps } from "../../games/craps/rules/CrapsText";
import { SIC_BO } from "../../games/dice/rules/SicBo";
import { CLASSIC_SLOT, SlotMachine, TOUCH_SLOT, VIDEO_SLOT } from "../../games/slots/rules/SlotMachines";
import { gameRules } from "../GameRules";

const rulesOf = (kind: StationKindId): string => (gameRules(kind) ?? []).join(" ");

const acceptedByAtom = ({ lineWins }: SlotMachine): string[] =>
    lineWins.filter(({ accepts }) => !accepts.includes("atom")).map(({ name }) => name);

describe("gameRules", () => {
    it("explains every game, and only games", () => {
        const unexplained = (Object.keys(STATION_KINDS) as StationKindId[]).filter((kind) => gameRules(kind) === null);
        expect(unexplained).toEqual(["concierge"]);
    });

    it("gives Blackjack's own house rules", () => {
        expect(gameRules("blackjack")).toEqual(expect.arrayContaining(describeHouseRules(DEFAULT_RULES_CONFIG)));
    });

    it("matches what Baccarat's bets pay", () => {
        const natural = { player: ["8h", "Ks"], banker: ["2h", "2s"] };
        const chips = { player: 100, playerPair: 100, bankerPair: 100 };
        const { player, bankerPair } = settleBets(chips, natural, DEFAULT_BACCARAT_RULES);
        expect([player, bankerPair].map((result) => result!.payoutCents)).toEqual([20_000, 120_000]);
        const { banker } = settleBets(
            { banker: 100 },
            { player: ["2h", "Ks"], banker: ["8h", "Ks"] },
            DEFAULT_BACCARAT_RULES,
        );
        expect(banker!.payoutCents).toBe(19_500);
        const { tie } = settleBets(
            { tie: 100 },
            { player: ["8h", "Ks"], banker: ["8h", "Ks"] },
            DEFAULT_BACCARAT_RULES,
        );
        expect(tie!.payoutCents).toBe(90_000);
        expect(rulesOf("baccarat")).toContain(
            "Player pays 1:1, Banker pays 1:1 less a 5% commission, and Tie pays 8:1.",
        );
        expect(rulesOf("baccarat")).toContain("Player Pair and Banker Pair each pay 11:1");
    });

    it("explains Craps under the rules that its player chose", () => {
        const british = { barred: "two", oddsLimit: "1x" };
        expect(gameRules("craps")).toEqual(describeCraps(DEFAULT_CRAPS_RULES));
        expect(gameRules("craps", british)).toEqual(
            describeCraps({ ...DEFAULT_CRAPS_RULES, barred: "two", oddsLimit: "1x" }),
        );
    });

    it("matches what Sic Bo pays", () => {
        const rolls = DIE_FACES.flatMap((a) => DIE_FACES.flatMap((b) => DIE_FACES.map((c): DieFace[] => [a, b, c])));
        const odds = SIC_BO.zones.flatMap(({ oddsFor }) => rolls.map(oddsFor));
        const best = Math.max(...odds.map((won) => (won === null ? 0 : won.pays / won.per)));
        expect(rulesOf("sic-bo")).toContain(`up to ${best}:1`);
    });

    it("matches how the slot machines pay", () => {
        // The text promises these, so a new pay table has to change it.
        expect(acceptedByAtom(CLASSIC_SLOT)).toEqual(["cherry"]);
        expect(acceptedByAtom(VIDEO_SLOT)).toEqual([]);
        const [best, ...others] = CLASSIC_SLOT.lineWins.map(({ name, pays }) => ({ name, pays: pays[3] }));
        expect(best.name).toBe("atom");
        expect(Math.max(...others.map(({ pays }) => pays))).toBeLessThan(best.pays);
        expect(CLASSIC_SLOT.lineWins.find(({ name }) => name === "cherry")?.pays[1]).toBeGreaterThan(0);
        expect(Math.min(...Object.keys(VIDEO_SLOT.scatter!.pays).map(Number))).toBe(3);
        expect(rulesOf("slots-video")).toContain(`all ${VIDEO_SLOT.lines.length} lines`);
        expect(STATION_KINDS["slots-video"].description).toContain("Five reels and twenty lines");
        expect([VIDEO_SLOT.reels.length, VIDEO_SLOT.lines.length]).toEqual([5, 20]);
    });

    it("matches how the touch screen machine plays", () => {
        const { reels, lines, lineWins, scatter, freeSpins } = TOUCH_SLOT;
        const withWild = reels.flatMap((reel, index) => (reel.includes("wild") ? [index] : []));
        expect(withWild).toEqual([1, 2, 3]);
        expect(lineWins.every(({ accepts }) => accepts.includes("wild"))).toBe(true);
        expect(scatter?.symbol).toBe("moon");
        expect(Object.keys(freeSpins!.awards)).toEqual(["3", "4", "5"]);
        expect(STATION_KINDS["slots-touch"].description).toContain("five reels and twenty lines");
        expect([reels.length, lines.length]).toEqual([5, 20]);
        expect(rulesOf("slots-touch")).toContain("win 8, 12 or 20 free spins, which pay 2 times as much");
    });
});
