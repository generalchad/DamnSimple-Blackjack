import { browserRandomInt } from "../browserRandomInt";

function draw(...values: number[]): void {
    jest.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
        (array as unknown as Uint32Array)[0] = values.shift()!;
        return array;
    });
}

describe("browserRandomInt", () => {
    afterEach(() => jest.restoreAllMocks());

    it("keeps a draw within the range", () => {
        draw(0, 31, 32, 65);
        expect([1, 2, 3, 4].map(() => browserRandomInt(32))).toEqual([0, 31, 0, 1]);
    });

    it("draws again rather than favour the low numbers", () => {
        // 2^32 is one more than a multiple of 3.
        draw(2 ** 32 - 1, 7);
        expect(browserRandomInt(3)).toBe(1);
    });

    it("uses the real source", () => {
        const seen = new Set(Array.from({ length: 200 }, () => browserRandomInt(4)));
        expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    });
});
