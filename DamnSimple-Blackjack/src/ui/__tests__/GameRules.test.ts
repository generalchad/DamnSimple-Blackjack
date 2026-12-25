import { STATION_KINDS, StationKindId } from "../../casino/floor/StationKinds";
import { describeHouseRules } from "../../game/rules/HouseRulesText";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { DIE_FACES, DieFace } from "../../games/dice/rules/DiceBets";
import { SIC_BO } from "../../games/dice/rules/SicBo";
import { CLASSIC_SLOT, SlotMachine, VIDEO_SLOT } from "../../games/slots/rules/SlotMachines";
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
});
