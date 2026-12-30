import { describeOffer } from "../StationOffer";

const act = (): void => undefined;
const blackjack = { name: "Blackjack", description: "Get closer to 21." };

describe("describeOffer", () => {
    it("says what a game is, and names the keys that work there", () => {
        expect(describeOffer({ ...blackjack, onSitDown: act })).toBe(
            "Blackjack. Get closer to 21. Press E to sit down.",
        );
        expect(describeOffer({ ...blackjack, onSitDown: act, onJoinOnline: act, onShowRules: act })).toBe(
            "Blackjack. Get closer to 21. Press E to sit down, Q to join an open table or F for the rules.",
        );
    });

    it("says when a station is not open yet", () => {
        const concierge = { name: "Concierge", description: "Get free chips." };
        expect(describeOffer({ ...concierge, actionLabel: "Open Cashier", onSitDown: act })).toBe(
            "Concierge. Get free chips. Press E to open cashier.",
        );
        expect(describeOffer(concierge)).toBe("Concierge. Coming Soon. Get free chips.");
        expect(describeOffer({ ...concierge, onShowRules: act })).toBe(
            "Concierge. Coming Soon. Get free chips. Press F for the rules.",
        );
    });
});
