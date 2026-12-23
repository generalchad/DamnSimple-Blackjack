import { contrastBetween, looksLit } from "../SignColors";

describe("the contrast of a sign", () => {
    it("is measured as accessibility guidelines do", () => {
        expect(contrastBetween("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
        expect(contrastBetween("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
        expect(contrastBetween("#3FE0D0", "#3fe0d0")).toBe(1);
        expect(contrastBetween("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
    });

    it.each([
        ["#FF6B2C", true],
        ["#D3262F", true],
        ["#1E5BB8", false],
        ["#000000", false],
    ])("tells that %s looks lit: %s", (neon, isLit) => {
        expect(looksLit(neon)).toBe(isLit);
    });
});
