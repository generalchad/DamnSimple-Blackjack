import { UI_IDEAL_WIDTH, UIScaleSettings } from "../../../Constants";
import { oddsOn } from "../../../games/craps/BetSlip";
import { CRAPS_BETS, POINT_NUMBERS } from "../../../games/craps/rules/CrapsBets";
import { FELT_BAR } from "../../../ui/FeltBarLayout";
import { layoutButtonBar } from "../../../ui/ButtonBarLayout";
import { EYE_HEIGHT, frameFelt } from "../../components/FeltFraming";
import { FeltArea, zoneBeside } from "../../components/FeltZoneLayout";
import { CRAPS_VIEW, CRAPS_ZONES, DICE_BOX, LANDING, LAYOUT_MIDDLE, MESSAGE, puckPlace, SEATS } from "../CrapsLayout";
import { CRAPS_PLACES } from "../CrapsPlaces";
import { roomToWall } from "../CrapsShape";

const PHONE = { width: 844, height: 390 };
const EVERYTHING: FeltArea[] = [...CRAPS_ZONES, DICE_BOX, MESSAGE, puckPlace(null), SEATS];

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
            expect(puck.near).toBeLessThanOrEqual(box.far + zone.labelDepth! + 0.05);
        }
    });

    it("keeps clear of where the dice come to rest", () => {
        const landing = edges(LANDING);
        for (const area of EVERYTHING) {
            const { left, far } = edges(area);
            expect(left < landing.right || far < landing.far).toBe(true);
        }
        expect(Math.max(...CRAPS_ZONES.map((zone) => edges(zone).left))).toBeLessThan(landing.right);
    });

    it("has the dice wait in their own box for the first player", () => {
        const { diceHome } = CRAPS_PLACES[0];
        expect(Math.abs(diceHome.x - DICE_BOX.x)).toBeLessThan(0.15);
        expect(Math.abs(diceHome.z - DICE_BOX.z)).toBeLessThan(0.15);
    });

    describe("under the arrow keys", () => {
        const beside = (id: string, right: number, up: number): string =>
            zoneBeside(
                CRAPS_ZONES,
                CRAPS_ZONES.find((zone) => zone.id === id)!,
                right,
                up,
            ).id;

        it.each([
            ["pass", 1, 0, "dontPass"],
            ["dontPass", -1, 0, "pass"],
            ["dontPass", 1, 0, "dontPass"],
            ["pass", 0, 1, "field"],
            ["field", 1, 0, "anySeven"],
            ["anyCraps", 0, 1, "dontCome"],
            ["place-4", 1, 0, "place-5"],
            ["place-10", 0, -1, "dontCome"],
        ])("goes from %s by (%d, %d) to %s", (from, right, up, to) => {
            expect(beside(from, right, up)).toBe(to);
        });

        it("reaches every spot from the Pass Line", () => {
            const reached = new Set(["pass"]);
            for (const from of reached) {
                for (const [right, up] of [
                    [1, 0],
                    [-1, 0],
                    [0, 1],
                    [0, -1],
                ]) {
                    reached.add(beside(from, right, up));
                }
            }
            expect(reached.size).toBe(CRAPS_ZONES.length);
        });
    });

    it("fits between the walls", () => {
        for (const area of EVERYTHING) {
            const { left, right, far, near } = edges(area);
            for (const [x, z] of [left, right].flatMap((side) => [far, near].map((end) => [side, end]))) {
                expect(roomToWall({ x, z })).toBeGreaterThan(0.05);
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
                    expect(left - LAYOUT_MIDDLE).toBeLessThan(halfDepth * aspect);
                    expect(LAYOUT_MIDDLE - right).toBeLessThan(halfDepth * aspect);
                    expect(far).toBeGreaterThan(z - halfDepth);
                    expect(near).toBeLessThan(z + halfDepth - covered * 2 * halfDepth);
                }
            }
        },
    );
});
