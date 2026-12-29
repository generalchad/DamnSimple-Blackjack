import { EYE_HEIGHT } from "../../components/FeltFraming";
import { frameBoard } from "../BoardFraming";

const TABLE = { width: 14, depth: 8 };
const NOTHING = { top: 0, bottom: 0, right: 0 };
/** How much of the table's plane a screen shows, from top to bottom. */
const seenBy = (fieldOfView: number) => 2 * EYE_HEIGHT * Math.tan(fieldOfView / 2);

it("shows the whole board on a wide screen, and turns it on a tall one", () => {
    const wide = frameBoard(TABLE, 16 / 9, NOTHING);
    expect(wide.isTurned).toBe(false);
    expect(seenBy(wide.fieldOfView)).toBeCloseTo(8);
    const tall = frameBoard(TABLE, 9 / 16, NOTHING);
    expect(tall.isTurned).toBe(true);
    expect(seenBy(tall.fieldOfView) * (9 / 16)).toBeCloseTo(8);
});

it("keeps the board clear of the panels", () => {
    const cover = { top: 0.1, bottom: 0.2, right: 0.1 };
    const { fieldOfView, x, z } = frameBoard(TABLE, 16 / 9, cover);
    const seen = seenBy(fieldOfView);
    const across = (seen * 16) / 9;
    // The player's right is toward -X, and the bottom of the screen toward +Z.
    expect(across / 2 + x).toBeGreaterThanOrEqual(7 + 0.1 * across - 1e-9);
    expect(seen / 2 + z).toBeGreaterThanOrEqual(4 + 0.2 * seen - 1e-9);
    expect(seen / 2 - z).toBeGreaterThanOrEqual(4 + 0.1 * seen - 1e-9);
});
