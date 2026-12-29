// src/multiplayer/__tests__/Protocol.test.ts
import { ClientMessage, MAX_WS_PAYLOAD_BYTES, PROTOCOL_VERSION, parseClientMessage } from "../Protocol";
import { FARTHEST_TOSS_DIRECTION, HARDEST_TOSS } from "../../core/dice/Toss";

const ACTION_IDS = {
    requestId: "req-1",
    roundId: "round-1",
    seatId: "seat-1",
};

const HAND_ACTION_IDS = {
    ...ACTION_IDS,
    handId: "hand-1",
};

const VALID_MESSAGES: ReadonlyArray<{ name: string; message: ClientMessage }> = [
    { name: "hello", message: { type: "hello", protocolVersion: PROTOCOL_VERSION } },
    { name: "ping", message: { type: "ping" } },
    { name: "request_snapshot", message: { type: "request_snapshot" } },
    {
        name: "place_bet",
        message: {
            type: "place_bet",
            ...ACTION_IDS,
            decisionId: "decision-1",
            betChips: 25,
        },
    },
    {
        name: "pass_bet",
        message: {
            type: "pass_bet",
            ...ACTION_IDS,
            decisionId: "decision-1",
        },
    },
    { name: "take_insurance", message: { type: "take_insurance", ...HAND_ACTION_IDS } },
    { name: "decline_insurance", message: { type: "decline_insurance", ...HAND_ACTION_IDS } },
    { name: "hit", message: { type: "hit", ...HAND_ACTION_IDS } },
    { name: "stand", message: { type: "stand", ...HAND_ACTION_IDS } },
    { name: "double_down", message: { type: "double_down", ...HAND_ACTION_IDS } },
    { name: "split", message: { type: "split", ...HAND_ACTION_IDS } },
    { name: "leave_table", message: { type: "leave_table", ...ACTION_IDS } },
    { name: "place_bets", message: { type: "place_bets", ...ACTION_IDS, bets: { pass: 10, "come-6": 5 } } },
    { name: "place_bets without bets", message: { type: "place_bets", ...ACTION_IDS, bets: {} } },
    { name: "press_ready", message: { type: "press_ready", ...ACTION_IDS } },
    { name: "pick_up_dice", message: { type: "pick_up_dice", ...ACTION_IDS } },
    {
        name: "throw_dice",
        message: { type: "throw_dice", ...ACTION_IDS, toss: { direction: -FARTHEST_TOSS_DIRECTION, strength: 1 } },
    },
    {
        name: "the hardest throw_dice",
        message: {
            type: "throw_dice",
            ...ACTION_IDS,
            toss: { direction: FARTHEST_TOSS_DIRECTION, strength: HARDEST_TOSS },
        },
    },
    { name: "match_move", message: { type: "match_move", ...ACTION_IDS, move: { angle: 12 } } },
    { name: "match_rules", message: { type: "match_rules", ...ACTION_IDS, rules: { pile: 5 } } },
    { name: "match_computer", message: { type: "match_computer", ...ACTION_IDS, seatIndex: 1, level: "hard" } },
    {
        name: "match_computer for an empty seat",
        message: { type: "match_computer", ...ACTION_IDS, seatIndex: 0, level: null },
    },
    {
        name: "match_choice",
        message: { type: "match_choice", ...ACTION_IDS, absentSeatId: "seat-2", choice: "computer" },
    },
    { name: "match_pose", message: { type: "match_pose", pose: [2, -1500, 940, 31_000, 40, 0, -3] } },
];

const INVALID_FIXTURES: ReadonlyArray<{ name: string; raw: string; code: string }> = [
    { name: "hello missing protocolVersion", raw: JSON.stringify({ type: "hello" }), code: "INVALID_FIELD" },
    {
        name: "hello with string protocolVersion",
        raw: JSON.stringify({ type: "hello", protocolVersion: "1" }),
        code: "INVALID_FIELD",
    },
    {
        name: "hello with fractional protocolVersion",
        raw: JSON.stringify({ type: "hello", protocolVersion: 1.5 }),
        code: "INVALID_FIELD",
    },
    {
        name: "hello with negative protocolVersion",
        raw: JSON.stringify({ type: "hello", protocolVersion: -1 }),
        code: "INVALID_FIELD",
    },
    ...[
        { type: "match_move", move: 3 },
        { type: "match_rules" },
        { type: "match_computer", seatIndex: -1, level: "easy" },
        { type: "match_computer", seatIndex: 1, level: "champion" },
        { type: "match_computer", seatIndex: 1 },
        { type: "match_choice", absentSeatId: "seat-2", choice: "shout" },
        { type: "match_choice", choice: "end" },
        { type: "match_pose" },
        { type: "match_pose", pose: [0.5] },
        { type: "match_pose", pose: ["1"] },
        { type: "match_pose", pose: [1e12] },
        { type: "match_pose", pose: Array(17).fill(0) },
    ].map((fields) => ({
        name: JSON.stringify(fields),
        raw: JSON.stringify({ ...ACTION_IDS, ...fields }),
        code: "INVALID_FIELD",
    })),
    { name: "ping as malformed JSON", raw: '{"type":"ping"', code: "INVALID_JSON" },
    { name: "request_snapshot as JSON array", raw: "[]", code: "INVALID_FIELD" },
    {
        name: "place_bet missing betChips",
        raw: JSON.stringify({ type: "place_bet", ...ACTION_IDS, decisionId: "decision-1" }),
        code: "INVALID_FIELD",
    },
    {
        name: "place_bet with fractional betChips",
        raw: JSON.stringify({
            type: "place_bet",
            ...ACTION_IDS,
            decisionId: "decision-1",
            betChips: 12.5,
        }),
        code: "INVALID_FIELD",
    },
    {
        name: "place_bet with negative betChips",
        raw: JSON.stringify({
            type: "place_bet",
            ...ACTION_IDS,
            decisionId: "decision-1",
            betChips: -5,
        }),
        code: "INVALID_FIELD",
    },
    {
        name: "place_bet with non-numeric betChips",
        raw: JSON.stringify({
            type: "place_bet",
            ...ACTION_IDS,
            decisionId: "decision-1",
            betChips: "25",
        }),
        code: "INVALID_FIELD",
    },
    {
        name: "place_bet missing requestId",
        raw: JSON.stringify({ type: "place_bet", ...ACTION_IDS, requestId: undefined, decisionId: "d", betChips: 5 }),
        code: "INVALID_FIELD",
    },
    {
        name: "place_bet with empty roundId",
        raw: JSON.stringify({
            type: "place_bet",
            ...ACTION_IDS,
            roundId: "",
            decisionId: "decision-1",
            betChips: 5,
        }),
        code: "INVALID_FIELD",
    },
    {
        name: "place_bet with non-string decisionId",
        raw: JSON.stringify({
            type: "place_bet",
            ...ACTION_IDS,
            decisionId: 7,
            betChips: 5,
        }),
        code: "INVALID_FIELD",
    },
    {
        name: "pass_bet missing decisionId",
        raw: JSON.stringify({ type: "pass_bet", ...ACTION_IDS }),
        code: "INVALID_FIELD",
    },
    {
        name: "pass_bet with non-string seatId",
        raw: JSON.stringify({ type: "pass_bet", ...ACTION_IDS, seatId: 3, decisionId: "decision-1" }),
        code: "INVALID_FIELD",
    },
    {
        name: "take_insurance missing handId",
        raw: JSON.stringify({ type: "take_insurance", ...ACTION_IDS }),
        code: "INVALID_FIELD",
    },
    {
        name: "take_insurance with numeric requestId",
        raw: JSON.stringify({ type: "take_insurance", ...HAND_ACTION_IDS, requestId: 9 }),
        code: "INVALID_FIELD",
    },
    {
        name: "decline_insurance missing handId",
        raw: JSON.stringify({ type: "decline_insurance", ...ACTION_IDS }),
        code: "INVALID_FIELD",
    },
    {
        name: "decline_insurance with empty seatId",
        raw: JSON.stringify({ type: "decline_insurance", ...HAND_ACTION_IDS, seatId: "" }),
        code: "INVALID_FIELD",
    },
    {
        name: "hit missing requestId",
        raw: JSON.stringify({ type: "hit", ...HAND_ACTION_IDS, requestId: undefined }),
        code: "INVALID_FIELD",
    },
    {
        name: "hit with non-string handId",
        raw: JSON.stringify({ type: "hit", ...HAND_ACTION_IDS, handId: null }),
        code: "INVALID_FIELD",
    },
    {
        name: "stand missing roundId",
        raw: JSON.stringify({ type: "stand", ...HAND_ACTION_IDS, roundId: undefined }),
        code: "INVALID_FIELD",
    },
    {
        name: "stand with non-string seatId",
        raw: JSON.stringify({ type: "stand", ...HAND_ACTION_IDS, seatId: 1 }),
        code: "INVALID_FIELD",
    },
    {
        name: "double_down missing handId",
        raw: JSON.stringify({ type: "double_down", ...ACTION_IDS }),
        code: "INVALID_FIELD",
    },
    {
        name: "double_down with empty handId",
        raw: JSON.stringify({ type: "double_down", ...HAND_ACTION_IDS, handId: "" }),
        code: "INVALID_FIELD",
    },
    {
        name: "split missing requestId",
        raw: JSON.stringify({ type: "split", ...HAND_ACTION_IDS, requestId: undefined }),
        code: "INVALID_FIELD",
    },
    {
        name: "split with boolean handId",
        raw: JSON.stringify({ type: "split", ...HAND_ACTION_IDS, handId: true }),
        code: "INVALID_FIELD",
    },
    {
        name: "leave_table missing roundId",
        raw: JSON.stringify({ type: "leave_table", ...ACTION_IDS, roundId: undefined }),
        code: "INVALID_FIELD",
    },
    {
        name: "leave_table with non-string seatId",
        raw: JSON.stringify({ type: "leave_table", ...ACTION_IDS, seatId: 2 }),
        code: "INVALID_FIELD",
    },
    ...[undefined, null, [], "pass", { pass: -1 }, { pass: 1.5 }, { pass: "10" }, { pass: 1e12 }].map((bets) => ({
        name: `place_bets with ${JSON.stringify(bets)}`,
        raw: JSON.stringify({ type: "place_bets", ...ACTION_IDS, bets }),
        code: "INVALID_FIELD",
    })),
    ...[
        undefined,
        {},
        { direction: 0 },
        { direction: 0, strength: 0 },
        { direction: 0, strength: HARDEST_TOSS + 1 },
        { direction: FARTHEST_TOSS_DIRECTION + 1, strength: 1 },
        { direction: -FARTHEST_TOSS_DIRECTION - 1, strength: 1 },
        { direction: 0.5, strength: 1 },
        { direction: "0", strength: 1 },
    ].map((toss) => ({
        name: `throw_dice with ${JSON.stringify(toss)}`,
        raw: JSON.stringify({ type: "throw_dice", ...ACTION_IDS, toss }),
        code: "INVALID_FIELD",
    })),
    ...["place_bets", "press_ready", "pick_up_dice", "throw_dice"].map((type) => ({
        name: `${type} without a seat`,
        raw: JSON.stringify({ type, ...ACTION_IDS, seatId: "", bets: {}, toss: { direction: 0, strength: 1 } }),
        code: "INVALID_FIELD",
    })),
    { name: "unknown message type", raw: JSON.stringify({ type: "fold" }), code: "UNKNOWN_TYPE" },
    { name: "missing message type", raw: JSON.stringify({}), code: "INVALID_FIELD" },
    { name: "non-string message type", raw: JSON.stringify({ type: 7 }), code: "INVALID_FIELD" },
    { name: "non-JSON text", raw: "not json", code: "INVALID_JSON" },
    { name: "JSON null", raw: "null", code: "INVALID_FIELD" },
    { name: "JSON string", raw: '"ping"', code: "INVALID_FIELD" },
    { name: "JSON number", raw: "42", code: "INVALID_FIELD" },
];

describe("multiplayer protocol", () => {
    it("exports the protocol constants", () => {
        expect(PROTOCOL_VERSION).toBe(2);
        expect(MAX_WS_PAYLOAD_BYTES).toBe(4096);
    });
});

describe("parseClientMessage", () => {
    it.each(VALID_MESSAGES)("accepts a valid $name message", ({ message }) => {
        const result = parseClientMessage(JSON.stringify(message));

        expect(result).toEqual({ ok: true, message });
    });

    it("ignores unrelated extra fields on valid messages", () => {
        const result = parseClientMessage(JSON.stringify({ type: "ping", extra: "ignored" }));

        expect(result).toEqual({ ok: true, message: { type: "ping" } });
    });

    it("accepts non-negative integer chip amounts, including zero", () => {
        const result = parseClientMessage(
            JSON.stringify({
                type: "place_bet",
                ...ACTION_IDS,
                decisionId: "decision-1",
                betChips: 0,
            }),
        );

        expect(result).toEqual({
            ok: true,
            message: { type: "place_bet", ...ACTION_IDS, decisionId: "decision-1", betChips: 0 },
        });
    });

    it.each(INVALID_FIXTURES)("rejects $name with $code", ({ raw, code }) => {
        const result = parseClientMessage(raw);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe(code);
            expect(result.reason.length).toBeGreaterThan(0);
        }
    });

    it("rejects an unsafe integer chip amount", () => {
        const raw = `{"type":"place_bet","requestId":"req-1","roundId":"round-1","seatId":"seat-1","decisionId":"d-1","betChips":9007199254740992}`;

        const result = parseClientMessage(raw);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("INVALID_FIELD");
        }
    });

    it("accepts a payload exactly at the byte limit and rejects one byte more", () => {
        const ping = JSON.stringify({ type: "ping" });
        const atLimit = " ".repeat(MAX_WS_PAYLOAD_BYTES - ping.length) + ping;
        const overLimit = ` ${atLimit}`;

        expect(parseClientMessage(atLimit)).toEqual({ ok: true, message: { type: "ping" } });

        const result = parseClientMessage(overLimit);
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("PAYLOAD_TOO_LARGE");
        }
    });

    it("counts payload size in UTF-8 bytes rather than string characters", () => {
        const prefix = '{"type":"ping","unused":"';
        const suffix = '"}';
        const fillerLength = MAX_WS_PAYLOAD_BYTES - prefix.length - suffix.length;
        const raw = `${prefix}${"é".repeat(fillerLength)}${suffix}`;

        expect(raw.length).toBeLessThanOrEqual(MAX_WS_PAYLOAD_BYTES);

        const result = parseClientMessage(raw);
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("PAYLOAD_TOO_LARGE");
        }
    });

    it("rejects an oversized payload even when it is not valid JSON", () => {
        const result = parseClientMessage("x".repeat(MAX_WS_PAYLOAD_BYTES + 1));

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("PAYLOAD_TOO_LARGE");
        }
    });
});
