import { Cast, characterOfPlayer, CHARACTER_IDS, drawCharacter } from "../Cast";

describe("Cast", () => {
    it("gives everybody the character that they chose, and one that lasts to those who did not say", () => {
        expect(characterOfPlayer({ look: 3, character: "mannequin" })).toBe("mannequin");
        const silent = characterOfPlayer({ look: 7 });
        expect(characterOfPlayer({ look: 7, character: null })).toBe(silent);
        // Such as from a newer version of the game.
        expect(characterOfPlayer({ look: 7, character: "somebody-new" })).toBe(silent);
        expect(silent).not.toBe("mannequin");
    });

    it("draws a character for a new player, whatever the dice say", () => {
        for (const random of [0, 0.3, 0.7, 0.999]) {
            expect(CHARACTER_IDS).toContain(drawCharacter(random));
        }
    });

    it("knows who sits at the player's table", () => {
        const cast = new Cast("pit-boss");
        expect(cast.at(2, true)).toBe("pit-boss");
        expect([0, 1, 2, 3].map((seat) => cast.at(seat, false))).not.toContain("pit-boss");
        cast.sitDown((seat) => (seat === 1 ? { look: 0, character: "pit-boss" } : null));
        expect(cast.at(1, false)).toBe("pit-boss");
        cast.sitDown(null);
        expect(cast.at(1, false)).not.toBe("pit-boss");
    });
});
