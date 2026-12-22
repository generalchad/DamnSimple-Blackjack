import { describeOffer } from "../StationOffer";

const act = (): void => undefined;

describe("describeOffer", () => {
    it("names the keys that work at a station", () => {
        expect(describeOffer({ name: "Blackjack", onSitDown: act })).toBe("Blackjack. Press Enter to sit down.");
        expect(describeOffer({ name: "Blackjack", onSitDown: act, onJoinOnline: act })).toBe(
            "Blackjack. Press Enter to sit down, or J to join an open table.",
        );
    });

    it("says when a station is not open yet", () => {
        expect(describeOffer({ name: "Baccarat" })).toBe("Baccarat. Opening soon.");
    });
});
