import type { MatchSeatView, MatchSnapshot } from "../../multiplayer/MatchProtocol";
import { matchMessage, MatchNews, nameOfSeat } from "../MatchMessages";

const seat = (seatIndex: number, changes: Partial<MatchSeatView> = {}): MatchSeatView => ({
    seatId: `seat-${seatIndex}`,
    seatIndex,
    status: "occupied",
    computer: null,
    isReady: false,
    hasStandIn: false,
    waitUntilMs: null,
    ...changes,
});
const ME = seat(0);
const FRIEND = seat(1);

function news(table: Partial<MatchSnapshot>, changes: Partial<MatchNews> = {}) {
    const whole = {
        phase: "Playing",
        seats: [ME, FRIEND],
        turnSeatId: ME.seatId,
        turnDeadlineMs: null,
        readyDeadlineMs: null,
        result: null,
        ...table,
    } as MatchSnapshot;
    return matchMessage({
        table: whole,
        ownSeatId: ME.seatId,
        isSolo: false,
        nowMs: 0,
        isMoving: false,
        lastMove: null,
        task: null,
        notice: null,
        fewestPlayers: 2,
        ...changes,
    });
}

it("says whose turn it is, and what the last move did on a line of its own", () => {
    expect(news({}).message).toEqual({ text: "Your turn", tone: "turn" });
    const { message, news: spoken } = news({ turnSeatId: FRIEND.seatId }, { lastMove: "Foul: No ball was hit" });
    expect(message.text).toBe("Foul: No ball was hit\nSeat 2 to play");
    expect(spoken).toBe("Foul: No ball was hit. Seat 2 to play");
    expect(news({}, { isMoving: true }).message.text).toBe("");
});

it("counts a turn down only near its end, and never aloud", () => {
    expect(news({ turnDeadlineMs: 45_000 }).message.text).toBe("Your turn");
    const { message, news: spoken } = news({ turnDeadlineMs: 9_500 });
    expect(message.text).toBe("Your turn · 10s");
    expect(spoken).toBe("Your turn");
});

it("tells how long a player who dropped out is waited for", () => {
    const away = seat(1, { status: "disconnected", waitUntilMs: 65_000 });
    expect(news({ seats: [ME, away], turnSeatId: away.seatId }).message.text).toBe(
        "Seat 2 lost connection · waiting 1:05",
    );
});

it("leads to the start of a match, and tells how the last one ended", () => {
    const empty = seat(1, { status: "empty" });
    expect(news({ phase: "Waiting", seats: [ME, empty] }).message.text).toBe("Wait for a player, or add the computer");
    expect(news({ phase: "Waiting" }).message.text).toBe("Press Ready when you are");
    expect(news({ phase: "Waiting", seats: [seat(0, { isReady: true }), FRIEND] }).message.text).toBe(
        "Waiting for the others",
    );
    const ended = (winnerSeatId: string | null) =>
        news({ phase: "Waiting", result: { ending: "played", winnerSeatId } } as Partial<MatchSnapshot>).message;
    expect(ended(ME.seatId)).toEqual({ text: "You win!", tone: "win" });
    expect(ended(FRIEND.seatId).text).toBe("Seat 2 wins");
    expect(ended(null).text).toBe("It is a draw");
});

it("numbers computers only when there are several", () => {
    const [one, other] = [seat(1, { computer: "easy" }), seat(2, { computer: "hard" })];
    expect(nameOfSeat(one, [ME, one], ME.seatId)).toBe("Computer");
    expect(nameOfSeat(other, [ME, one, other], ME.seatId)).toBe("Computer 3");
    expect(nameOfSeat(ME, [ME, one], ME.seatId)).toBe("You");
});
