jest.mock("@babylonjs/core", () => ({}));

import { computeSeatAnchor, LOCAL_SEAT_SLOT } from "../SeatArcLayout";
import { FELT_TEXTURE_HEIGHT, FELT_TEXTURE_WIDTH, feltSpotCentres, feltUvAt } from "../FeltTexture";

describe.each([6, 7])("feltSpotCentres with %i seats", (maxSeats) => {
    it("paints one circle per seat", () => {
        expect(feltSpotCentres(maxSeats)).toHaveLength(maxSeats);
    });

    it("aligns every visual slot with its seat anchor", () => {
        const centres = feltSpotCentres(maxSeats);
        for (let slot = 0; slot < maxSeats; slot++) {
            const anchor = computeSeatAnchor(slot, slot === LOCAL_SEAT_SLOT, maxSeats);
            const [u, v] = feltUvAt(anchor.x, anchor.z);
            expect(centres[slot].x).toBeCloseTo(u * FELT_TEXTURE_WIDTH, 6);
            expect(centres[slot].y).toBeCloseTo(v * FELT_TEXTURE_HEIGHT, 6);
        }
    });
});

it("omits the seven-seat leftmost spot from a six-seat table", () => {
    const omitted = feltSpotCentres(7)[6];
    const sixSeatCentres = feltSpotCentres(6);
    expect(sixSeatCentres.every((centre) => Math.hypot(centre.x - omitted.x, centre.y - omitted.y) > 1)).toBe(true);
    expect(omitted.x).toBeLessThan(FELT_TEXTURE_WIDTH / 2);
});
