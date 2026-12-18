import { CHIP_DIAMETER, CHIP_THICKNESS } from "../../../Constants";
import {
    HandAnchor,
    betSpotForHand,
    fitToRoom,
    handBets,
    layoutHalfWidth,
    layoutHandBets,
    projectOntoFelt,
    roomForHand,
} from "../BetLayout";

const BET = 20;

function anchorAt(x: number, scale = 1): HandAnchor {
    return { x, y: 0.05, z: 2.2, farEdgeZ: 1.5, scale };
}

describe("BetLayout", () => {
    describe("handBets", () => {
        it("keeps the stake on the felt while the hand plays", () => {
            expect(handBets(BET, null, 10)).toEqual({ stake: BET, winnings: 0, insurance: 10 });
        });

        it("takes a loss, leaves a push and adds winnings to a win", () => {
            expect(handBets(BET, 0)).toEqual({ stake: 0, winnings: 0, insurance: 0 });
            expect(handBets(BET, BET)).toEqual({ stake: BET, winnings: 0, insurance: 0 });
            expect(handBets(BET, BET * 2.5)).toEqual({ stake: BET, winnings: BET * 1.5, insurance: 0 });
        });
    });

    describe("layoutHandBets", () => {
        it("stacks chips upward, each one leaning toward the dealer", () => {
            const chips = layoutHandBets(handBets(15, null));
            expect(chips).toHaveLength(3);
            chips.forEach((chip, level) => {
                expect(chip.denomination.value).toBe(5);
                expect(chip.y).toBeCloseTo((level + 0.5) * CHIP_THICKNESS);
            });
            expect(chips[2].z).toBeLessThan(chips[1].z);
            expect(chips[1].z).toBeLessThan(chips[0].z);
        });

        it("centres the stake and puts the largest value on the player's left", () => {
            const chips = layoutHandBets(handBets(125, null));
            const hundred = chips.find((chip) => chip.denomination.value === 100)!;
            const quarter = chips.find((chip) => chip.denomination.value === 25)!;
            expect(hundred.x).toBeGreaterThan(quarter.x);
            expect(hundred.x + quarter.x).toBeCloseTo(0, 1);
        });

        it("puts winnings on the player's right of the stake and insurance on its left", () => {
            const stakeCount = layoutHandBets(handBets(BET, null)).length;
            const won = layoutHandBets(handBets(BET, BET * 2));
            const insured = layoutHandBets(handBets(BET, null, BET / 2));

            const [stake, winnings] = [won.slice(0, stakeCount), won.slice(stakeCount)];
            expect(winnings.length).toBeGreaterThan(0);
            const leftmostWinnings = Math.max(...winnings.map((chip) => chip.x));
            stake.forEach((chip) => expect(chip.x - CHIP_DIAMETER).toBeGreaterThan(leftmostWinnings));

            const insuranceCount = insured.length - stakeCount;
            const [insurance, insuredStake] = [insured.slice(0, insuranceCount), insured.slice(insuranceCount)];
            expect(insurance.length).toBeGreaterThan(0);
            const rightmostInsurance = Math.min(...insurance.map((chip) => chip.x));
            insuredStake.forEach((chip) => expect(chip.x + CHIP_DIAMETER).toBeLessThan(rightmostInsurance));
        });

        it("centres the whole row on the hand", () => {
            const chips = layoutHandBets(handBets(BET, BET * 2.5));
            const xs = chips.map((chip) => chip.x);
            expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 1);
        });

        it("draws nothing for a lost hand", () => {
            expect(layoutHandBets(handBets(BET, 0))).toEqual([]);
            expect(layoutHalfWidth([])).toBe(0);
        });
    });

    describe("roomForHand", () => {
        it("gives a lone hand open felt and split hands the space between them", () => {
            const lone = roomForHand([anchorAt(0)], 0);
            const split = roomForHand([anchorAt(-0.9), anchorAt(0.9), anchorAt(3)], 0);
            expect(split).toBeLessThan(1.8);
            expect(lone).toBeGreaterThan(split);
        });
    });

    describe("fitToRoom", () => {
        it("leaves chips that fit at full size", () => {
            expect(fitToRoom(CHIP_DIAMETER / 2, 1, 10)).toBe(1);
        });

        it("shrinks chips that would reach a neighbour's", () => {
            const halfWidth = 1.5;
            const room = 1.2;
            expect(halfWidth * fitToRoom(halfWidth, 1, room)).toBeCloseTo(room / 2);
            expect(halfWidth * 0.5 * fitToRoom(halfWidth, 0.5, room)).toBeCloseTo(room / 2);
        });
    });

    describe("betSpotForHand", () => {
        it("sits just beyond the cards, toward the dealer and centred on them", () => {
            const anchor = anchorAt(0.4);
            const spot = betSpotForHand(anchor, 1);
            expect(spot.x).toBe(0.4);
            expect(spot.scale).toBe(1);
            expect(spot.z + CHIP_DIAMETER / 2).toBeLessThan(anchor.farEdgeZ);
        });

        it("follows a waiting hand's smaller scale and the table's fit", () => {
            expect(betSpotForHand(anchorAt(0, 0.65), 1).scale).toBeCloseTo(0.65);
            expect(betSpotForHand(anchorAt(0, 0.65), 0.5).scale).toBeCloseTo(0.325);
        });
    });

    describe("projectOntoFelt", () => {
        const camera = { x: 0, y: 15, z: 0 };

        it("leaves a hand on the felt where it is", () => {
            const anchor = { ...anchorAt(2), y: 0 };
            expect(projectOntoFelt(anchor, camera)).toEqual(anchor);
        });

        it("moves a hand below the felt to where the camera sees it, and shrinks it to match", () => {
            const below = { x: 3.3, y: -1.5, z: 2.2, farEdgeZ: 1.75, scale: 0.65 };
            const projected = projectOntoFelt(below, camera);
            const t = 15 / 16.5;
            expect(projected.x).toBeCloseTo(3.3 * t);
            expect(projected.z).toBeCloseTo(2.2 * t);
            expect(projected.farEdgeZ).toBeCloseTo(1.75 * t);
            expect(projected.scale).toBeCloseTo(0.65 * t);
            expect(projected.y).toBe(0);
        });
    });
});
