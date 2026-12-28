import type { TableMate } from "../../ui/TableCompany";
import { Theme } from "../../ui/Theme";
import { RED_DICE } from "./DiceVisual";
import { writeOnFelt } from "./FeltPrint";

/** The most seats that any online table has. */
const MOST_SEATS = 7;
const AWAY_ALPHA = 0.4;

/**
 * Paints the seats of an online table side by side: a number in a ring for a player who is still betting, a full
 * disc for one who is ready, faint for one who is away, and a die on whoever has the dice. The player's own seat has a
 * bright rim.
 */
export function paintSeats(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    mates: readonly TableMate[],
): void {
    ctx.clearRect(0, 0, width, height);
    const step = width / MOST_SEATS;
    const radius = Math.min(step, height) * 0.4;
    mates.forEach(({ number, isMe, state, hasDice }, index) => {
        const [x, y] = [step * (index + 0.5), height / 2];
        ctx.globalAlpha = state === "away" ? AWAY_ALPHA : 1;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2 * Math.PI);
        ctx.fillStyle = state === "ready" ? Theme.color.mustard : "rgba(6, 18, 23, 0.72)";
        ctx.fill();
        ctx.lineWidth = radius * (isMe ? 0.24 : 0.1);
        ctx.strokeStyle = isMe ? Theme.color.bulbLit : Theme.color.feltPrint;
        ctx.stroke();
        const ink = state === "ready" ? Theme.color.page : Theme.color.mustard;
        writeOnFelt(ctx, String(number), x, y + radius * 0.08, radius * 1.3, ink, radius * 1.6);
        if (hasDice) {
            paintDie(ctx, x + radius * 0.95, y - radius * 0.75, radius * 0.85);
        }
        ctx.globalAlpha = 1;
    });
}

function paintDie(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.fillStyle = RED_DICE.body;
    ctx.beginPath();
    ctx.roundRect(x - size / 2, y - size / 2, size, size, size * 0.2);
    ctx.fill();
    ctx.fillStyle = RED_DICE.pips;
    for (const at of [-0.25, 0, 0.25]) {
        ctx.beginPath();
        ctx.arc(x + at * size, y + at * size, size * 0.1, 0, 2 * Math.PI);
        ctx.fill();
    }
}
