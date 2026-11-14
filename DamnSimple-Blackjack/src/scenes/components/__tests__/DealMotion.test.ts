import { Constants } from "../../../Constants";
import { sampleDealMotion } from "../DealMotion";

const TIMES = Array.from({ length: 101 }, (_, step) => step / 100);

describe("sampleDealMotion", () => {
    it("starts flat and face down on the deck", () => {
        const start = sampleDealMotion(0);
        expect(start.travel).toBe(0);
        expect(start.lift).toBeCloseTo(0);
        expect(start.flip).toBe(0);
        expect(start.yaw).toBeCloseTo(0);
    });

    it("lands exactly on its place, turned over and square", () => {
        const end = sampleDealMotion(1);
        expect(end.travel).toBe(1);
        expect(end.lift).toBeCloseTo(0);
        expect(end.flip).toBe(1);
        expect(end.yaw).toBeCloseTo(0);
    });

    it("never moves backwards or turns back", () => {
        for (let i = 1; i < TIMES.length; i++) {
            const before = sampleDealMotion(TIMES[i - 1]);
            const after = sampleDealMotion(TIMES[i]);
            expect(after.travel).toBeGreaterThanOrEqual(before.travel);
            expect(after.flip).toBeGreaterThanOrEqual(before.flip);
        }
    });

    it("leaves the deck quickly and settles slowly", () => {
        expect(sampleDealMotion(1 / 3).travel).toBeGreaterThan(0.5);
        expect(sampleDealMotion(0.75).travel).toBeGreaterThan(0.95);
    });

    it("rises to the arc height and never dips below the slide", () => {
        const lifts = TIMES.map((time) => sampleDealMotion(time).lift);
        expect(Math.max(...lifts)).toBeCloseTo(Constants.DEAL_ARC_HEIGHT, 2);
        expect(Math.min(...lifts)).toBeGreaterThanOrEqual(0);
    });

    it("keeps the turning card clear of the table", () => {
        // A card turning end over end reaches half its length below its centre when it stands upright.
        for (const time of TIMES) {
            const { lift, flip } = sampleDealMotion(time);
            const reachBelowCentre = (Constants.CARD_HEIGHT / 2) * Math.sin(Math.PI * flip);
            expect(lift).toBeGreaterThanOrEqual(reachBelowCentre);
        }
    });

    it("clamps times outside the deal", () => {
        expect(sampleDealMotion(-1)).toEqual(sampleDealMotion(0));
        expect(sampleDealMotion(2)).toEqual(sampleDealMotion(1));
    });
});
