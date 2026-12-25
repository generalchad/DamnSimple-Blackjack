import { PACK, readCard } from "../CardCodes";
import { bankerDraws, Coup, dealCoup, dealOrder, pointsOf, totalOf, winnerOf } from "../Coup";

/** Deals from cards in the order they leave the shoe: Player, Banker, Player, Banker, then any third cards. */
function deal(...cards: string[]): Coup {
    let next = 0;
    return dealCoup(() => {
        const card = cards[next++];
        if (card === undefined) {
            throw new Error("The coup drew more cards than it should.");
        }
        return card;
    });
}

/** Two cards that make a total. */
const HANDS = ["10h Kd", "Ah Kd", "2h Kd", "3h Kd", "4h Kd", "5h Kd", "6h Kd", "7h Kd", "8h Kd", "9h Kd"].map((hand) =>
    hand.split(" "),
);
/** A card that counts for each number of points. */
const THIRDS = ["Qc", "Ac", "2c", "3c", "4c", "5c", "6c", "7c", "8c", "9c"];

describe("Baccarat cards", () => {
    it("has 52 different cards in a pack, and reads each one", () => {
        expect(new Set(PACK).size).toBe(52);
        expect(readCard("10h")).toEqual({ rank: "10", suit: "Hearts" });
        expect(() => readCard("1h")).toThrow(RangeError);
        expect(() => readCard("Kx")).toThrow(RangeError);
        expect(() => readCard("")).toThrow(RangeError);
    });

    it("counts an Ace as 1, tens and pictures as 0, and only the last digit of a total", () => {
        expect(["Ah", "2h", "9h", "10h", "Jh", "Qh", "Kh"].map(pointsOf)).toEqual([1, 2, 9, 0, 0, 0, 0]);
        expect(totalOf(["7h", "8d"])).toBe(5);
        expect(totalOf(["9h", "9d", "9c"])).toBe(7);
    });
});

describe("dealCoup", () => {
    it("follows the published table for every total and every third card", () => {
        // A row for each Banker total from 0. A column for each value of Player's third card from 0.
        const table = [
            "DDDDDDDDDD",
            "DDDDDDDDDD",
            "DDDDDDDDDD",
            "DDDDDDDDSD",
            "SSDDDDDDSS",
            "SSSSDDDDSS",
            "SSSSSSDDSS",
            "SSSSSSSSSS",
        ];
        table.forEach((row, bankerTotal) =>
            [...row].forEach((move, playerThird) => {
                const player = HANDS[0];
                const banker = HANDS[bankerTotal];
                const coup = deal(player[0], banker[0], player[1], banker[1], THIRDS[playerThird], "Jd");
                expect(coup.player).toEqual([...player, THIRDS[playerThird]]);
                expect([bankerTotal, playerThird, coup.banker.length]).toEqual([
                    bankerTotal,
                    playerThird,
                    move === "D" ? 3 : 2,
                ]);
            }),
        );
    });

    it("lets Player draw up to 5 and stand on 6 and 7, after which Banker does the same", () => {
        for (let playerTotal = 0; playerTotal <= 7; playerTotal++) {
            for (let bankerTotal = 0; bankerTotal <= 7; bankerTotal++) {
                const [player, banker] = [HANDS[playerTotal], HANDS[bankerTotal]];
                const coup = deal(player[0], banker[0], player[1], banker[1], "Qc", "Jd");
                expect(coup.player).toHaveLength(playerTotal <= 5 ? 3 : 2);
                if (playerTotal >= 6) {
                    expect(coup.banker).toHaveLength(bankerTotal <= 5 ? 3 : 2);
                }
            }
        }
        expect(bankerDraws(5, null)).toBe(true);
        expect(bankerDraws(6, null)).toBe(false);
    });

    it("stops at once when either hand has 8 or 9", () => {
        for (const natural of [8, 9]) {
            for (let other = 0; other <= 9; other++) {
                const [high, low] = [HANDS[natural], HANDS[other]];
                expect(deal(high[0], low[0], high[1], low[1])).toEqual({ player: high, banker: low });
                expect(deal(low[0], high[0], low[1], high[1])).toEqual({ player: low, banker: high });
            }
        }
    });

    it("names the winner, and lists the cards in the order they were dealt", () => {
        const coup = deal("2h", "3h", "Kd", "Kc", "5c", "9d");
        expect(coup).toEqual({ player: ["2h", "Kd", "5c"], banker: ["3h", "Kc", "9d"] });
        expect(winnerOf(coup)).toBe("player");
        expect(dealOrder(coup).map(({ card }) => card)).toEqual(["2h", "3h", "Kd", "Kc", "5c", "9d"]);
        expect(winnerOf({ player: ["2h", "Kd"], banker: ["9h", "Kc"] })).toBe("banker");
        expect(winnerOf({ player: ["6h", "Kd"], banker: ["3h", "3c"] })).toBe("tie");
        expect(dealOrder({ player: ["6h", "Kd"], banker: ["2h", "3c", "Ad"] }).map(({ side }) => side)).toEqual([
            "player",
            "banker",
            "player",
            "banker",
            "banker",
        ]);
    });
});
