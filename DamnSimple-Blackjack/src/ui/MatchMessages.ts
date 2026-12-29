import type { MatchResult, MatchSeatView, MatchSnapshot } from "../multiplayer/MatchProtocol";
import type { TableMessage } from "./StatusStrip";

/** The clock shows only when it starts to matter. */
const CLOCK_FROM_SECONDS = 20;

/** What to call a seat, as the player reads it. */
export function nameOfSeat(seat: MatchSeatView, seats: readonly MatchSeatView[], ownSeatId: string): string {
    if (seat.seatId === ownSeatId) {
        return "You";
    }
    const isOnlyComputer = seats.filter(({ computer }) => computer !== null).length === 1;
    if (seat.computer !== null) {
        return isOnlyComputer ? "Computer" : `Computer ${seat.seatIndex + 1}`;
    }
    return `Seat ${seat.seatIndex + 1}`;
}

/** What the match tells the player, besides the board itself. */
export interface MatchNews {
    readonly table: MatchSnapshot | null;
    readonly ownSeatId: string;
    readonly isSolo: boolean;
    readonly nowMs: number;
    /** Whether a move is being shown. */
    readonly isMoving: boolean;
    /** What the last move did, such as "Scratch". */
    readonly lastMove: string | null;
    /** What the player has to do on their turn, if it is not plain. */
    readonly task: string | null;
    /** Something that the player just tried and could not do. */
    readonly notice: string | null;
    readonly fewestPlayers: number;
}

/** The sign at the top of the screen, in one line or two. `news` is the same in one line, without the clock. */
export function matchMessage(match: MatchNews): { message: TableMessage; news: string } {
    const { text, clock = "", tone = "neutral" } = write(match);
    return { message: { text: `${text}${clock}`, tone }, news: text.replace("\n", ". ") };
}

function write(match: MatchNews): { text: string; clock?: string; tone?: TableMessage["tone"] } {
    const { table, ownSeatId, notice, isMoving, nowMs } = match;
    if (notice !== null) {
        return { text: notice };
    }
    if (table === null) {
        return { text: "" };
    }
    if (isMoving) {
        return { text: "" };
    }
    if (table.phase !== "Playing") {
        return waitingText(match, table);
    }
    const { seats, turnSeatId, turnDeadlineMs } = table;
    const last = match.lastMove === null ? "" : `${match.lastMove}\n`;
    const seat = seats.find(({ seatId }) => seatId === turnSeatId);
    if (seat === undefined) {
        return { text: last.trimEnd() };
    }
    const isMine = turnSeatId === ownSeatId;
    if (!isMine && seat.status === "disconnected" && !seat.hasStandIn) {
        const name = nameOfSeat(seat, seats, ownSeatId);
        const wait = secondsUntil(seat.waitUntilMs, nowMs);
        return { text: `${name} lost connection`, clock: wait > 0 ? ` · waiting ${minutes(wait)}` : "" };
    }
    const left = secondsUntil(turnDeadlineMs, nowMs);
    const clock = turnDeadlineMs !== null && left <= CLOCK_FROM_SECONDS ? ` · ${left}s` : "";
    if (!isMine) {
        return { text: `${last}${nameOfSeat(seat, seats, ownSeatId)} to play`, clock };
    }
    return { text: `${last}${match.task ?? "Your turn"}`, clock, tone: "turn" };
}

function waitingText(
    { ownSeatId, isSolo, nowMs, fewestPlayers }: MatchNews,
    table: MatchSnapshot,
): { text: string; clock?: string; tone?: TableMessage["tone"] } {
    const { seats, result, readyDeadlineMs } = table;
    const own = seats.find(({ seatId }) => seatId === ownSeatId);
    if (own?.isReady !== true && result !== null) {
        return endingText(result, seats, ownSeatId);
    }
    if (isSolo) {
        return { text: "Press Play to start" };
    }
    const taken = seats.filter(({ status }) => status !== "empty");
    if (taken.length < fewestPlayers) {
        return { text: "Wait for a player, or add the computer" };
    }
    const left = secondsUntil(readyDeadlineMs, nowMs);
    const clock = readyDeadlineMs !== null ? ` · ${minutes(left)}` : "";
    return own?.isReady === true
        ? { text: "Waiting for the others", clock }
        : { text: "Press Ready when you are", clock };
}

function endingText(
    { ending, winnerSeatId }: MatchResult,
    seats: readonly MatchSeatView[],
    ownSeatId: string,
): { text: string; tone?: TableMessage["tone"] } {
    if (ending === "stopped") {
        return { text: "The match was stopped. Nobody lost" };
    }
    if (winnerSeatId === null) {
        return { text: "It is a draw" };
    }
    if (winnerSeatId === ownSeatId) {
        return { text: ending === "left" ? "You win. The others left" : "You win!", tone: "win" };
    }
    const winner = seats.find(({ seatId }) => seatId === winnerSeatId);
    return { text: winner === undefined ? "The match is over" : `${nameOfSeat(winner, seats, ownSeatId)} wins` };
}

function secondsUntil(timeMs: number | null, nowMs: number): number {
    return timeMs === null ? 0 : Math.max(0, Math.ceil((timeMs - nowMs) / 1000));
}

function minutes(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
