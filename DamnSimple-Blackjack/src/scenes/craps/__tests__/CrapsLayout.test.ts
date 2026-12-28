import { STATION_KINDS } from "../../../casino/floor/StationKinds";
import { SCENE_UNITS_PER_METRE } from "../../../casino/floor/StationPlacement";
import { UI_IDEAL_WIDTH, UIScaleSettings } from "../../../Constants";
import { oddsOn } from "../../../games/craps/BetSlip";
import { CRAPS_BETS, POINT_NUMBERS } from "../../../games/craps/rules/CrapsBets";
import { FELT_BAR } from "../../../ui/FeltBarLayout";
import { layoutButtonBar } from "../../../ui/ButtonBarLayout";
import { EYE_HEIGHT, frameFelt } from "../../components/FeltFraming";
import type { FeltArea } from "../../components/FeltZoneLayout";
import { CRAPS_VIEW, CRAPS_ZONES, LANE, MESSAGE, puckPlace, SEATS } from "../CrapsLayout";
import { leanOverDice } from "../DiceCamera";
import { DICE_HOME, DIE_REACH } from "../DiceToss";

const PHONE = { width: 844, height: 390 };
const EVERYTHING: FeltArea[] = [...CRAPS_ZONES, MESSAGE, puckPlace(null), LANE];

const edges = ({ x, z, width, depth }: FeltArea) => ({
    left: x + width / 2,
    right: x - width / 2,
    far: z - depth / 2,
    near: z + depth / 2,
});

/** What the buttons under the felt cover on a screen, at each size a player can choose for them. */
const coveredShares = (screen: { width: number; height: number }) =>
    Object.values(UIScaleSettings).map(
        ({ scale }) =>
            layoutButtonBar(FELT_BAR.controls, FELT_BAR.firstRow, screen, UI_IDEAL_WIDTH / scale).coveredShare,
    );

describe("the Craps felt", () => {
    it("has a spot for every bet, with Odds on the spot of the bet they back", () => {
        const taken = CRAPS_ZONES.flatMap(({ id }) => [id, oddsOn(id)]).filter((id) => id !== null);
        expect([...taken].sort()).toEqual([...CRAPS_BETS].sort());
    });

    it("lets nothing on it cover anything else", () => {
        EVERYTHING.forEach((area, index) => {
            for (const other of EVERYTHING.slice(index + 1)) {
                const apart =
                    Math.abs(area.x - other.x) - (area.width + other.width) / 2 > 0.01 ||
                    Math.abs(area.z - other.z) - (area.depth + other.depth) / 2 > 0.01;
                expect([area, other, apart]).toEqual([area, other, true]);
            }
        });
    });

    it("keeps the puck in the name strip of its number", () => {
        for (const number of POINT_NUMBERS) {
            const zone = CRAPS_ZONES.find(({ id }) => id === `place-${number}`)!;
            const [puck, box] = [edges(puckPlace(number)), edges(zone)];
            expect(puck.left).toBeLessThan(box.left);
            expect(puck.right).toBeGreaterThan(box.right);
            expect(puck.far).toBeGreaterThan(box.far);
            expect(puck.near).toBeLessThanOrEqual(box.far + zone.labelDepth! + 0.03);
        }
    });

    it("shows who is at the table in the lane, on the near side of the dice", () => {
        const [seats, lane] = [edges(SEATS), edges(LANE)];
        expect(seats.far).toBeGreaterThan(DICE_HOME.z + DIE_REACH);
        expect(seats.near).toBeLessThan(lane.near);
        expect(seats.left).toBeLessThan(lane.left);
        expect(seats.right).toBeGreaterThan(lane.right);
    });

    it("fits on the table", () => {
        const { space } = STATION_KINDS.craps;
        if (space.shape !== "table") {
            throw new Error("Craps is played at a table.");
        }
        const radius = (space.depth / 2 - 0.14) * SCENE_UNITS_PER_METRE;
        const reach = ((space.length - space.depth) / 2) * SCENE_UNITS_PER_METRE;
        for (const area of EVERYTHING) {
            const { left, right, far, near } = edges(area);
            for (const [x, z] of [left, right].flatMap((side) => [far, near].map((end) => [side, end]))) {
                expect(Math.hypot(Math.max(0, Math.abs(x) - reach), z)).toBeLessThan(radius);
            }
        }
    });

    it("has every spot at least 44 px high and wide on a phone, whatever the size of the buttons", () => {
        for (const covered of coveredShares(PHONE)) {
            const { fieldOfView } = frameFelt(CRAPS_VIEW, PHONE.width / PHONE.height, covered);
            const pixelsPerUnit = PHONE.height / (2 * EYE_HEIGHT * Math.tan(fieldOfView / 2));
            for (const { id, width, depth } of CRAPS_ZONES) {
                expect({ id, px: Math.min(width, depth) * pixelsPerUnit >= 44 }).toEqual({ id, px: true });
            }
        }
    });

    it.each([{ width: 1440, height: 810 }, { width: 1024, height: 768 }, PHONE, { width: 390, height: 844 }])(
        "stays in view above the buttons on a screen of $width by $height",
        (screen) => {
            const aspect = screen.width / screen.height;
            for (const covered of coveredShares(screen)) {
                const { fieldOfView, z } = frameFelt(CRAPS_VIEW, aspect, covered);
                const halfDepth = EYE_HEIGHT * Math.tan(fieldOfView / 2);
                for (const { left, right, far, near } of EVERYTHING.map(edges)) {
                    expect(Math.max(Math.abs(left), Math.abs(right))).toBeLessThan(halfDepth * aspect);
                    expect(far).toBeGreaterThan(z - halfDepth);
                    expect(near).toBeLessThan(z + halfDepth - covered * 2 * halfDepth);
                }
            }
        },
    );

    it("keeps the lane in view while the player leans in, and starts from the usual view", () => {
        for (const screen of [{ width: 1440, height: 810 }, { width: 1024, height: 768 }, PHONE]) {
            for (const covered of coveredShares(screen)) {
                const frame = frameFelt(CRAPS_VIEW, screen.width / screen.height, covered);
                expect(leanOverDice(frame, covered, 0)).toEqual({ x: -0, y: EYE_HEIGHT, z: frame.z, tilt: 0 });
                const eye = leanOverDice(frame, covered, 1);
                const halfHeight = Math.tan(frame.fieldOfView / 2);
                const { left, right, far, near } = edges(LANE);
                for (const [x, z] of [left, right].flatMap((side) => [far, near].map((end) => [side, end]))) {
                    // How far the point is along the way the camera looks, and above and beside the middle of that.
                    const [back, down] = [z - eye.z, eye.y];
                    const ahead = down * Math.cos(eye.tilt) - back * Math.sin(eye.tilt);
                    const up = (-back * Math.cos(eye.tilt) - down * Math.sin(eye.tilt)) / ahead / halfHeight;
                    const aside = Math.abs(x - eye.x) / ahead / halfHeight / (screen.width / screen.height);
                    expect(aside).toBeLessThan(1);
                    expect(up).toBeLessThan(1);
                    expect(up).toBeGreaterThan(-1 + 2 * covered);
                }
            }
        }
    });
});
