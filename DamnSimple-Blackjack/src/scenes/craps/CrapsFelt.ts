import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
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
import { FeltPrint, layPrint, paintZone, writeOnFelt } from "../components/FeltPrint";
import type { FeltArea, FeltZone } from "../components/FeltZoneLayout";
import type { FloorKit } from "../floor/FloorKit";
import { box } from "../floor/RoundEndedTable";
import { SCENE_UNITS_PER_METRE, TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import { CRAPS_ZONES, DICE_WALL, LANE } from "./CrapsLayout";
import { DICE_HOME } from "./DiceToss";

type Context = CanvasRenderingContext2D;

/** Everything printed on the felt lies inside this. */
const PRINT: FeltArea = { x: 0, z: 0, width: 14, depth: 6 };

const WITH_DICE = "#1F6FC4";
const AGAINST_DICE = "#B3262E";
const NUMBERS = "#8A5A12";
const ONE_ROLL = "#6B3FA0";

/** The Field's numbers between its two best ones. */
const FIELD_MIDDLE = [3, 4, 9, 10, 11];

interface ZonePrint {
    readonly name: string;
    /** A second, smaller line, or null for a spot with no room for one. */
    readonly pays: string | null;
    readonly color: string;
}

const upper = (text: string): string => text.toUpperCase();

function printOf(id: CrapsSpot, rules: CrapsRules): ZonePrint {
    switch (id) {
        case "pass":
            return { name: "PASS LINE", pays: "1 TO 1", color: WITH_DICE };
        case "dontPass":
            return { name: "DON'T PASS", pays: barText(rules), color: AGAINST_DICE };
        case "come":
            return { name: "COME", pays: "1 TO 1", color: WITH_DICE };
        case "dontCome":
            return { name: "DON'T COME", pays: barText(rules), color: AGAINST_DICE };
        case "field":
            return { name: "FIELD", pays: null, color: ONE_ROLL };
        case "anySeven":
            return { name: "ANY 7", pays: upper(describeOdds(ANY_SEVEN_ODDS, " to ")), color: ONE_ROLL };
        case "anyCraps":
            return { name: "ANY CRAPS", pays: upper(describeOdds(ANY_CRAPS_ODDS, " to ")), color: ONE_ROLL };
    }
    const [bet, number] = id.split("-");
    if (bet === "place") {
        const odds = placeOdds(Number(number) as PointNumber, rules);
        return { name: number, pays: upper(describeOdds(odds, " to ")), color: NUMBERS };
    }
    return bet === "come"
        ? { name: "COME", pays: null, color: WITH_DICE }
        : { name: "DON'T", pays: null, color: AGAINST_DICE };
}

function barText({ barred }: CrapsRules): string {
    return `BAR ${barred === "twelve" ? 12 : 2}`;
}

/** Paints a spot's strip, with its name on the player's left and what it pays on their right. */
function paintNames(ctx: Context, zone: FeltZone & { readonly id: CrapsSpot }, rules: CrapsRules): void {
    const { id, x, z, width, depth, labelDepth = 0 } = zone;
    const { name, pays, color } = printOf(id, rules);
    paintZone(ctx, zone, color);
    const ink = Theme.color.signFace;
    const middle = z - depth / 2 + (labelDepth + 0.07) / 2 + 0.01;
    const size = labelDepth * 0.62;
    if (id.startsWith("place-")) {
        // The right end of the strip is for the puck.
        writeOnFelt(ctx, name, -x - width / 2 + 0.33, middle, labelDepth * 0.9, ink, 0.5);
        writeOnFelt(ctx, pays ?? "", -x + 0.03, middle, 0.19, ink, 0.62);
    } else if (pays === null) {
        writeOnFelt(ctx, name, -x, middle, size, ink, width - 0.16);
    } else {
        writeOnFelt(ctx, `${name}  ${pays}`, -x, middle, size, ink, width - 0.3);
    }
    if (id === "field") {
        paintField(ctx, zone, rules);
    }
}

/** The numbers that win on the Field, with the two that can pay more at its ends. */
function paintField(ctx: Context, { x, z, width, labelDepth = 0 }: FeltZone, { fieldTriple }: CrapsRules): void {
    const row = z + labelDepth / 2 + 0.02;
    const ends = [
        { number: 2, at: -1, isTriple: fieldTriple === "two" },
        { number: 12, at: 1, isTriple: fieldTriple === "twelve" },
    ];
    for (const { number, at, isTriple } of ends) {
        const middle = -x + at * (width / 2 - 0.42);
        ctx.strokeStyle = Theme.color.mustard;
        ctx.lineWidth = 0.03;
        ctx.beginPath();
        ctx.arc(middle, row - 0.06, 0.2, 0, 2 * Math.PI);
        ctx.stroke();
        writeOnFelt(ctx, String(number), middle, row - 0.05, 0.25, Theme.color.mustard, 0.34);
        writeOnFelt(ctx, isTriple ? "3 TO 1" : "2 TO 1", middle, row + 0.25, 0.14, Theme.color.mustard, 0.7);
    }
    const room = width - 1.7;
    FIELD_MIDDLE.forEach((number, index) => {
        const at = -x + ((index + 0.5) / FIELD_MIDDLE.length - 0.5) * room;
        writeOnFelt(ctx, String(number), at, row, 0.25, Theme.color.feltPrint, 0.4);
    });
}

/** Marks off the part of the table that belongs to the dice. */
function paintLane(ctx: Context): void {
    const { x, z, width, depth } = LANE;
    const [left, top] = [-x - width / 2, z - depth / 2];
    ctx.beginPath();
    ctx.roundRect(left, top, width, depth, 0.16);
    ctx.fillStyle = "rgba(6, 18, 23, 0.16)";
    ctx.fill();
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = 0.035;
    ctx.stroke();
    // Arrowheads show which way to throw.
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 0.05;
    for (const step of [0, 1, 2]) {
        const tip = -1.6 + step * 0.42;
        ctx.beginPath();
        ctx.moveTo(-x - 0.34, tip + 0.24);
        ctx.lineTo(-x, tip);
        ctx.lineTo(-x + 0.34, tip + 0.24);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
    paintStarburst(ctx, -x, DICE_HOME.z, 0.95, 0.2, 8, "rgba(224, 178, 74, 0.2)");
    writeOnFelt(ctx, "GRAB  ·  SHAKE  ·  FLICK", -x, top + depth - 0.2, 0.2, Theme.color.feltPrint, width - 0.4);
}

export function paintCrapsPrint(ctx: Context, rules: CrapsRules): void {
    CRAPS_ZONES.forEach((zone) => paintNames(ctx, zone, rules));
    paintLane(ctx);
}

/** The betting spots, with what they pay under these rules. */
export function layCrapsPrint(kit: FloorKit, rules: CrapsRules): FeltPrint {
    return layPrint(kit, "crapsPrint", PRINT, (ctx) => paintCrapsPrint(ctx, rules));
}

/**
 * The wall that the dice bounce off, at the far end of their lane.
 * @param brass The table's own, so that the cap is drawn together with the rest of its brass.
 */
export function buildDiceWall(kit: FloorKit, brass: StandardMaterial): Mesh[] {
    const metres = (units: number): number => units / SCENE_UNITS_PER_METRE;
    const far = LANE.z - LANE.depth / 2;
    const rubber = kit.material("crapsWall", { color: "#7E1F24", glow: 0.3, shine: 0.1 });
    const wall = (top: number, bottom: number, depth: number, material: StandardMaterial): Mesh =>
        box(
            kit,
            material,
            { width: metres(LANE.width), depth: metres(depth), bottom, top },
            metres(LANE.x),
            metres(far + depth / 2),
        );
    const top = TABLE_TOP_HEIGHT + metres(DICE_WALL.height);
    return [
        wall(top, TABLE_TOP_HEIGHT, DICE_WALL.thickness, rubber),
        wall(top + 0.008, top, DICE_WALL.thickness * 0.6, brass),
    ];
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
