import { PEBBLES_SHOWN_MS, PEBBLES } from "../../core/__tests__/pebbles";
import {
    ABANDONED_MATCH_MS,
    COMPUTER_THINKS_MS,
    EMPTY_TABLE_CLOSE_MS,
    MATCH_WAIT_MS,
    READY_WINDOW_MS,
} from "../TableTimes";
import { SimulatedMatch } from "./simulatedMatch";

const TAKE_ONE = { take: 1 };

let match: SimulatedMatch;

/** Ann and Bo play, and Ann begins. */
function startMatch(): void {
    match.sit("ann");
    match.sit("bo");
    match.ready("ann", "bo");
    expect(match.turn).toBe("ann");
}

function left(): number {
    return (match.view.state as { left: number }).left;
}

beforeEach(() => {
    match = SimulatedMatch.ofPebbles();
});

describe("Sitting down for a match", () => {
    it("starts once everyone is ready, and not with one player", () => {
        match.sit("ann");
        match.ready("ann");
        expect(match.view).toMatchObject({ phase: "Waiting", readyDeadlineMs: null });
        match.sit("bo");
        expect(match.view.phase).toBe("Waiting");
        match.ready("bo");
        expect(match.view).toMatchObject({ phase: "Playing", players: ["s-1", "s-2"], turnSeatId: "s-1" });
    });

    it("lets only the first player choose the rules, and asks everyone again", () => {
        match.sit("ann");
        match.sit("bo");
        match.ready("bo");
        expect(match.act("bo", { type: "match_rules", rules: { pile: 5 } })).toBe("ILLEGAL_ACTION");
        expect(match.act("ann", { type: "match_rules", rules: { pile: 5, joker: true } })).toBe("ok");
        expect(match.view.rules).toEqual({ pile: 5 });
        expect(match.seat("bo")?.isReady).toBe(false);
        match.act("ann", { type: "leave_table" });
        expect(match.view.hostSeatId).toBe(match.idOf("bo"));
    });

    it("fills seats with the computer, and frees them again", () => {
        match.sit("ann");
        expect(match.act("ann", { type: "match_computer", seatIndex: 0, level: "easy" })).toBe("ILLEGAL_ACTION");
        expect(match.act("ann", { type: "match_computer", seatIndex: 9, level: "easy" })).toBe("ILLEGAL_ACTION");
        match.act("ann", { type: "match_computer", seatIndex: 1, level: "easy" });
        match.act("ann", { type: "match_computer", seatIndex: 1, level: "hard" });
        expect(match.view.seats[1]).toMatchObject({ computer: "hard" });
        match.act("ann", { type: "match_computer", seatIndex: 1, level: null });
        expect(match.view.seats).toHaveLength(1);
    });

    it("frees the seat of somebody who keeps a ready player waiting", () => {
        match.sit("ann");
        match.sit("bo");
        match.ready("ann");
        match.wait(READY_WINDOW_MS);
        expect(match.idOf("bo")).toBe("none");
        expect(match.idOf("ann")).not.toBe("none");
    });

    it("keeps a dropped player's seat for a while, then lets it go and closes the table", () => {
        match.sit("ann");
        match.drop("ann");
        match.wait(MATCH_WAIT_MS - 1);
        expect(match.idOf("ann")).not.toBe("none");
        match.wait(1);
        expect(match.view.phase).toBe("Empty");
        match.wait(EMPTY_TABLE_CLOSE_MS);
        expect(match.isClosed).toBe(true);
    });

    it("refuses a player when every seat is taken", () => {
        ["ann", "bo", "cy"].forEach((guestId) => match.sit(guestId));
        expect(match.sit("di")).toBe("TABLE_BUSY");
    });
});

describe("Playing a match", () => {
    it("takes moves in turn, once each, and only allowed ones", () => {
        startMatch();
        const { roundId } = match.view;
        expect(match.move("bo", TAKE_ONE)).toBe("NOT_YOUR_TURN");
        expect(match.move("ann", { take: 4 })).toBe("ILLEGAL_ACTION");
        expect(match.move("ann", { take: "all" } as never)).toBe("ILLEGAL_ACTION");
        expect(match.move("ann", TAKE_ONE)).toBe("ok");
        expect(match.move("bo", TAKE_ONE)).toBe("ok");
        expect(match.act("ann", { type: "match_move", move: TAKE_ONE }, roundId)).toBe("STALE_ROUND");
        expect(left()).toBe(8);
    });

    it("names the winner, and lets the other player begin the next match", () => {
        startMatch();
        ["ann", "bo", "ann", "bo", "ann", "bo", "ann", "bo", "ann"].forEach((guestId) => match.move(guestId, TAKE_ONE));
        match.move("bo", TAKE_ONE);
        expect(match.view).toMatchObject({
            phase: "Waiting",
            result: { ending: "played", winnerSeatId: match.idOf("bo") },
            state: { left: 0 },
        });
        match.ready("ann", "bo");
        expect(match.turn).toBe("bo");
        expect(match.view.result).toBeNull();
    });

    it("moves for a slow player, starting to count only once the last move was shown", () => {
        startMatch();
        match.move("ann", TAKE_ONE);
        match.wait(PEBBLES_SHOWN_MS + PEBBLES.moveMs - 1);
        expect(match.turn).toBe("bo");
        match.wait(1);
        expect(match.turn).toBe("ann");
        expect(match.moves).toHaveLength(2);
    });

    it("stops and lets the other player choose after three moves in a row without the player", () => {
        startMatch();
        for (let turn = 0; turn < 3; turn += 1) {
            match.move("ann", TAKE_ONE);
            match.wait(PEBBLES_SHOWN_MS + PEBBLES.moveMs);
        }
        match.move("ann", TAKE_ONE);
        match.wait(60_000);
        expect(match.turn).toBe("bo");
        expect(match.view.turnDeadlineMs).toBeNull();
        expect(match.seat("bo")!.waitUntilMs).toBeLessThanOrEqual(match.nowMs);
        expect(match.move("bo", TAKE_ONE)).toBe("ok");
        expect(match.seat("bo")!.waitUntilMs).toBeNull();
    });

    it("lets the computer play its own seats, after a moment", () => {
        match.sit("ann");
        match.act("ann", { type: "match_computer", seatIndex: 1, level: "hard" });
        match.ready("ann");
        match.move("ann", TAKE_ONE);
        expect(match.turn).toBe("computer");
        match.wait(PEBBLES_SHOWN_MS + COMPUTER_THINKS_MS - 1);
        expect(left()).toBe(9);
        match.wait(1);
        expect(left()).toBe(8);
        expect(match.turn).toBe("ann");
    });
});

describe("A player who drops", () => {
    beforeEach(startMatch);

    it("keeps the match, for two minutes and longer, and goes on where it was", () => {
        match.move("ann", TAKE_ONE);
        match.drop("bo");
        const deed = { type: "match_choice", absentSeatId: match.idOf("bo"), choice: "end" } as const;
        match.wait(MATCH_WAIT_MS - 1);
        expect(match.act("ann", deed)).toBe("ILLEGAL_ACTION");
        match.wait(60_000);
        expect(left()).toBe(9);
        match.sit("bo");
        expect(match.move("bo", TAKE_ONE)).toBe("ok");
        expect(match.act("ann", deed)).toBe("ILLEGAL_ACTION");
    });

    it("does not stop the other player's own turn", () => {
        match.drop("bo");
        expect(match.view.turnDeadlineMs).not.toBeNull();
        expect(match.move("ann", TAKE_ONE)).toBe("ok");
        expect(match.view.turnDeadlineMs).toBeNull();
    });

    it.each(["wait", "computer", "end"] as const)("lets the other player choose: %s", (choice) => {
        match.move("ann", TAKE_ONE);
        match.drop("bo");
        match.wait(MATCH_WAIT_MS);
        const absentSeatId = match.idOf("bo");
        expect(match.act("ann", { type: "match_choice", absentSeatId, choice })).toBe("ok");
        match.wait(PEBBLES_SHOWN_MS + COMPUTER_THINKS_MS);
        if (choice === "wait") {
            expect(match.turn).toBe("bo");
            expect(match.seat("bo")!.waitUntilMs).toBeGreaterThan(match.nowMs);
        } else if (choice === "computer") {
            expect(match.turn).toBe("ann");
            expect(match.seat("bo")!.hasStandIn).toBe(true);
            match.sit("bo");
            match.move("ann", TAKE_ONE);
            match.wait(PEBBLES_SHOWN_MS + COMPUTER_THINKS_MS);
            expect(match.turn).toBe("bo");
        } else {
            expect(match.view.result).toEqual({ ending: "stopped", winnerSeatId: null });
        }
    });

    it("stops a match that nobody carries on, and frees the seats", () => {
        match.drop("ann");
        match.drop("bo");
        match.wait(ABANDONED_MATCH_MS);
        expect(match.view).toMatchObject({ phase: "Empty", seats: [] });
    });

    it("finds the match again after the service restarts", () => {
        match.move("ann", TAKE_ONE);
        match.restart(600_000);
        expect(match.seat("ann")!.waitUntilMs).toBe(match.nowMs + MATCH_WAIT_MS);
        match.sit("bo");
        match.sit("ann");
        expect(match.move("bo", TAKE_ONE)).toBe("ok");
        expect(left()).toBe(8);
    });

    it("clears a saved match away that no longer makes sense, and keeps the players", () => {
        match.restart(0, (json) => json.replace(/"playerCount":2/, '"playerCount":7'));
        expect(match.view).toMatchObject({ phase: "Waiting", state: null });
        expect(match.idOf("ann")).not.toBe("none");
    });

    it("throws for saved seats that cannot be right", () => {
        expect(() => match.restart(0, (json) => json.replace(/"guestId":"bo"/, '"guestId":null'))).toThrow("seats[1]");
        expect(() => match.restart(0, (json) => json.replace('"game":"pebbles"', '"game":"chess"'))).toThrow("pebbles");
    });
});

describe("A player who leaves", () => {
    it("gives a match between two to the other", () => {
        startMatch();
        const bo = match.idOf("bo");
        match.act("ann", { type: "leave_table" });
        expect(match.view).toMatchObject({ phase: "Waiting", result: { ending: "left", winnerSeatId: bo } });
        expect(match.idOf("ann")).toBe("none");
    });

    it("leaves a match among three to the computer", () => {
        ["ann", "bo", "cy"].forEach((guestId) => match.sit(guestId));
        match.ready("ann", "bo", "cy");
        match.act("ann", { type: "leave_table" });
        expect(match.turn).toBe("computer");
        match.wait(COMPUTER_THINKS_MS);
        expect(match.turn).toBe("bo");
        match.act("bo", { type: "leave_table" });
        expect(match.view.phase).toBe("Playing");
        match.act("cy", { type: "leave_table" });
        expect(match.view).toMatchObject({ phase: "Empty", seats: [] });
    });

    it("ends a match against the computer", () => {
        match.sit("ann");
        match.act("ann", { type: "match_computer", seatIndex: 1, level: "easy" });
        match.ready("ann");
        match.act("ann", { type: "leave_table" });
        expect(match.view.phase).toBe("Empty");
    });

    it("refuses what belongs to another game or another seat", () => {
        startMatch();
        expect(match.act("ann", { type: "pick_up_dice" } as never)).toBe("ILLEGAL_ACTION");
        expect(match.act("cy", { type: "press_ready" })).toBe("NOT_SEATED");
        expect(match.act("ann", { type: "press_ready" })).toBe("WRONG_PHASE");
    });
});
