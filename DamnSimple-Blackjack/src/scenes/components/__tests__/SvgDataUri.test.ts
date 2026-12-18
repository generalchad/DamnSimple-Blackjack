import { withSvgPixelSize } from "../SvgDataUri";

const CARD =
    "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='-120 -167 240 334' >" +
    "<rect width='239' height='333' fill='%23FEFEFE'/></svg>";

describe("withSvgPixelSize", () => {
    it("sizes a root element that has only a viewBox", () => {
        expect(withSvgPixelSize(CARD, 256, 358)).toBe(
            "data:image/svg+xml,<svg width='256' height='358' xmlns='http://www.w3.org/2000/svg' " +
                "viewBox='-120 -167 240 334' ><rect width='239' height='333' fill='%23FEFEFE'/></svg>",
        );
    });

    it("replaces a size the root element already has", () => {
        const sized = 'data:image/svg+xml,<svg width="100%" height="50" viewBox="0 0 2 3"></svg>';
        expect(withSvgPixelSize(sized, 20, 30)).toBe(
            "data:image/svg+xml,<svg width='20' height='30' viewBox=\"0 0 2 3\"></svg>",
        );
    });

    it("leaves the sizes of child elements alone", () => {
        expect(withSvgPixelSize(CARD, 256, 358)).toContain("<rect width='239' height='333'");
    });

    it("returns any other URI unchanged", () => {
        const base64 = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=";
        expect(withSvgPixelSize(base64, 256, 358)).toBe(base64);
    });
});
