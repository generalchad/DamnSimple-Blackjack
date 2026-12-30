import type { CrapsSpot } from "../../games/craps/BetSlip";
import {
    ANY_CRAPS_ODDS,
    ANY_SEVEN_ODDS,
    placeOdds,
    Point,
    POINT_NUMBERS,
    PointNumber,
} from "../../games/craps/rules/CrapsBets";
import type { CrapsRules } from "../../games/craps/rules/CrapsRules";
import { describeOdds } from "../../games/craps/rules/CrapsText";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { FeltPrint, layPrint, writeOnFelt } from "../components/FeltPrint";
import { FeltArea, ZONE_CORNER } from "../components/FeltZoneLayout";
import type { FloorKit } from "../floor/FloorKit";
import { CRAPS_ZONES, CrapsZone, DICE_BOX, LANDING } from "./CrapsLayout";
import { CRAPS_SHAPE } from "./CrapsShape";

type Context = CanvasRenderingContext2D;

/** Everything printed on the felt lies inside this. */
const PRINT: FeltArea = { x: 0.5, z: 0, width: 14.8, depth: 5.7 };

/** A colour for the letters, and a faint one behind them. */
interface Ink {
    readonly letters: string;
    readonly ground: string;
}
const WITH_DICE: Ink = { letters: Theme.color.signFace, ground: "rgba(24, 92, 170, 0.5)" };
const AGAINST_DICE: Ink = { letters: "#FFD9CF", ground: "rgba(176, 32, 42, 0.62)" };
const NUMBERS: Ink = { letters: Theme.color.bulbLit, ground: "rgba(6, 18, 23, 0.34)" };
const ONE_ROLL: Ink = { letters: Theme.color.mustard, ground: "rgba(84, 44, 130, 0.55)" };

/** The Field's numbers between its two best ones. */
const FIELD_MIDDLE = [3, 4, 9, 10, 11];
/** A real table spells these two out, because upside down they look like each other. */
const SPELLED: Partial<Record<PointNumber, string>> = { 6: "SIX", 9: "NINE" };

interface ZonePrint {
    readonly name: string;
    /** A second, smaller line, or null for a spot with no room for one. */
    readonly pays: string | null;
    readonly ink: Ink;
}

const upper = (text: string): string => text.toUpperCase();

function printOf(id: CrapsSpot, rules: CrapsRules): ZonePrint {
    switch (id) {
        case "pass":
            return { name: "PASS LINE", pays: "PAYS 1 TO 1", ink: WITH_DICE };
        case "dontPass":
            return { name: "DON'T PASS", pays: barText(rules), ink: AGAINST_DICE };
        case "come":
            return { name: "COME", pays: "PAYS 1 TO 1", ink: WITH_DICE };
        case "dontCome":
            return { name: "DON'T COME", pays: barText(rules), ink: AGAINST_DICE };
        case "field":
            return { name: "FIELD", pays: "ONE ROLL", ink: ONE_ROLL };
        case "anySeven":
            return { name: "ANY 7", pays: upper(describeOdds(ANY_SEVEN_ODDS, " to ")), ink: ONE_ROLL };
        case "anyCraps":
            return { name: "ANY CRAPS", pays: upper(describeOdds(ANY_CRAPS_ODDS, " to ")), ink: ONE_ROLL };
    }
    const [bet, number] = id.split("-");
    if (bet === "place") {
        const point = Number(number) as PointNumber;
        return {
            name: SPELLED[point] ?? number,
            pays: upper(describeOdds(placeOdds(point, rules), " to ")),
            ink: NUMBERS,
        };
    }
    return bet === "come"
        ? { name: "COME", pays: null, ink: WITH_DICE }
        : { name: "DON'T", pays: null, ink: AGAINST_DICE };
}

function barText({ barred }: CrapsRules): string {
    return `BAR ${barred === "twelve" ? 12 : 2}`;
}

function outline(ctx: Context, { x, z, width, depth }: FeltArea, ground: string): void {
    ctx.beginPath();
    ctx.roundRect(-x - width / 2, z - depth / 2, width, depth, ZONE_CORNER);
    ctx.fillStyle = ground;
    ctx.fill();
    ctx.strokeStyle = Theme.color.feltPrint;
    ctx.lineWidth = 0.045;
    ctx.stroke();
}

/** Prints a spot: its name as large as there is room for, and what it pays. Chips go beside the name or below it. */
function paintSpot(ctx: Context, zone: CrapsZone, rules: CrapsRules): void {
    const { id, x, z, width, depth, labelDepth = 0, labelWidth } = zone;
    const { name, pays, ink } = printOf(id, rules);
    outline(ctx, zone, ink.ground);
    const left = -x - width / 2;
    if (id === "field") {
        paintField(ctx, zone, rules, ink);
    } else if (labelWidth !== undefined) {
        const middle = left + labelWidth / 2 + 0.06;
        const room = labelWidth - 0.18;
        writeOnFelt(ctx, name, middle, z - depth * 0.11, depth * 0.6, ink.letters, room);
        writeOnFelt(ctx, pays ?? "", middle, z + depth * 0.31, 0.2, ink.letters, room);
    } else if (pays !== null) {
        // The right end of the strip is for the puck.
        const line = z - depth / 2 + labelDepth / 2 + 0.05;
        writeOnFelt(ctx, name, left + 0.38, line, 0.42, ink.letters, 0.6);
        writeOnFelt(ctx, pays, left + 0.98, line, 0.2, ink.letters, 0.5);
    } else {
        writeOnFelt(ctx, name, -x, z - depth / 2 + labelDepth / 2 + 0.04, 0.21, ink.letters, width - 0.14);
    }
}

/** The numbers that win on the Field, with the two that can pay more at its ends. */
function paintField(ctx: Context, { x, z, width }: CrapsZone, { fieldTriple }: CrapsRules, { letters }: Ink): void {
    const left = -x - width / 2;
    writeOnFelt(ctx, "FIELD", left + 0.88, z - 0.03, 0.56, letters, 1.45);
    const ends = [
        { number: 2, at: left + 2.05, isTriple: fieldTriple === "two" },
        { number: 12, at: left + 4.62, isTriple: fieldTriple === "twelve" },
    ];
    for (const { number, at, isTriple } of ends) {
        ctx.strokeStyle = letters;
        ctx.lineWidth = 0.035;
        ctx.beginPath();
        ctx.arc(at, z - 0.1, 0.27, 0, 2 * Math.PI);
        ctx.stroke();
        writeOnFelt(ctx, String(number), at, z - 0.08, 0.34, letters, 0.42);
        writeOnFelt(ctx, isTriple ? "3 TO 1" : "2 TO 1", at, z + 0.31, 0.17, letters, 0.7);
    }
    FIELD_MIDDLE.forEach((number, index) => {
        writeOnFelt(ctx, String(number), left + 2.62 + index * 0.36, z - 0.05, 0.32, Theme.color.feltPrint, 0.34);
    });
}

/** Marks where the dice wait for the player in the middle, and the end of the table that they fly to. */
function paintDiceParts(ctx: Context): void {
    const { x, z, width, depth } = DICE_BOX;
    ctx.save();
    ctx.setLineDash([0.12, 0.09]);
    outline(ctx, { ...DICE_BOX, width: width - 0.05, depth: depth - 0.05 }, "rgba(6, 18, 23, 0.2)");
    ctx.restore();
    writeOnFelt(ctx, "DICE", -x, z + depth * 0.33, 0.19, Theme.color.mustard, width - 0.3);

    // Faint, so that the dice stand out on it. It reads the right way up for somebody who throws.
    ctx.save();
    ctx.translate(-LANDING.x, LANDING.z);
    ctx.rotate(-Math.PI / 2);
    ctx.globalAlpha = 0.3;
    paintStarburst(ctx, 0, -0.45, 1.05, 0.22, 8, Theme.color.mustard);
    writeOnFelt(ctx, "DAMN SIMPLE", 0, 0.95, 0.5, Theme.color.feltPrint, 3.4);
    writeOnFelt(ctx, "CRAPS", 0, 1.4, 0.3, Theme.color.feltPrint, 2);
    ctx.restore();
}

export function paintCrapsPrint(ctx: Context, rules: CrapsRules): void {
    CRAPS_ZONES.forEach((zone) => paintSpot(ctx, zone, rules));
    paintDiceParts(ctx);
}

/** The betting spots, with what they pay under these rules. */
export function layCrapsPrint(kit: FloorKit, rules: CrapsRules): FeltPrint {
    return layPrint(kit, "crapsPrint", PRINT, (ctx) => paintCrapsPrint(ctx, rules), CRAPS_SHAPE.felt);
}

/** The round marker that says ON at the point, and OFF on a first roll. */
export function paintPuck(ctx: Context, size: number, point: Point): void {
    ctx.clearRect(0, 0, size, size);
    const isOn = point !== null && POINT_NUMBERS.includes(point);
    ctx.fillStyle = isOn ? Theme.color.signFace : "#15181C";
    ctx.strokeStyle = isOn ? "#15181C" : Theme.color.signFace;
    ctx.lineWidth = size * 0.06;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.45, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    writeOnFelt(ctx, isOn ? "ON" : "OFF", size / 2, size * 0.54, size * 0.42, ctx.strokeStyle, size * 0.72);
}
