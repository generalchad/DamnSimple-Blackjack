import { FLOOR_EMOTES, floorPointOf, HEADING_STEPS, headingOfSpot, toFloorSpot } from "../FloorProtocol";
import { parseClientMessage, PROTOCOL_VERSION } from "../Protocol";

const parse = (message: unknown) => parseClientMessage(JSON.stringify(message));

describe("lobby messages from a browser", () => {
    it.each([
        { type: "floor_move", x: -40, z: 12, heading: 0, level: 1 },
        { type: "floor_sit", stationId: "blackjack-1" },
        { type: "floor_sit", stationId: null },
        ...FLOOR_EMOTES.map((emote) => ({ type: "floor_emote", emote })),
        { type: "floor_character", character: "pit-boss" },
        { type: "join_station", stationId: "blackjack-1", room: null },
        { type: "join_station", stationId: "blackjack-1", room: 2 },
        { type: "leave_station" },
        { type: "hello", protocolVersion: PROTOCOL_VERSION, floor: { room: null } },
        { type: "hello", protocolVersion: PROTOCOL_VERSION, floor: { room: 3 } },
        { type: "hello", protocolVersion: PROTOCOL_VERSION },
    ])("accepts %j", (message) => {
        expect(parse(message)).toEqual({ ok: true, message });
    });

    it.each([
        { type: "floor_move", x: 0.5, z: 0, heading: 0 },
        { type: "floor_move", x: 0, z: 1e9, heading: 0 },
        { type: "floor_move", x: 0, z: 0 },
        { type: "floor_move", x: 0, z: 0, heading: HEADING_STEPS },
        { type: "floor_move", x: 0, z: 0, heading: -1 },
        { type: "floor_move", x: 0, z: 0, heading: 0, level: -1 },
        { type: "floor_move", x: 0, z: 0, heading: 0, level: 64 },
        { type: "floor_move", x: 0, z: 0, heading: 0, level: "1" },
        { type: "floor_sit" },
        { type: "floor_sit", stationId: "" },
        { type: "floor_emote", emote: "hello there" },
        { type: "floor_character" },
        { type: "floor_character", character: "Hello there" },
        { type: "floor_character", character: "x".repeat(25) },
        { type: "join_station", stationId: "x".repeat(65), room: null },
        { type: "join_station", stationId: "blackjack-1" },
        { type: "join_station", stationId: "blackjack-1", room: 0 },
        { type: "hello", protocolVersion: PROTOCOL_VERSION, floor: {} },
        { type: "hello", protocolVersion: PROTOCOL_VERSION, floor: "yes" },
        { type: "hello", protocolVersion: PROTOCOL_VERSION, floor: null },
    ])("rejects %j", (message) => {
        expect(parse(message)).toMatchObject({ ok: false, code: "INVALID_FIELD" });
    });

    it("takes a move without a level as one on the first floor", () => {
        const older = { type: "floor_move", x: 1, z: 2, heading: 3 };
        expect(parse(older)).toEqual({ ok: true, message: { ...older, level: 0 } });
    });

    it("drops every field that it does not know", () => {
        expect(parse({ type: "floor_emote", emote: "wave", text: "hello" })).toEqual({
            ok: true,
            message: { type: "floor_emote", emote: "wave" },
        });
    });
});

describe("places on the wire", () => {
    it("keeps a place to within half a step", () => {
        const spot = toFloorSpot({ x: -12.34, z: 5.06 }, Math.PI / 2, 2);
        expect(spot).toEqual({ x: -123, z: 51, heading: HEADING_STEPS / 4, level: 2 });
        expect(headingOfSpot(spot)).toBeCloseTo(Math.PI / 2, 9);
        expect(floorPointOf(spot)).toEqual({ x: -12.3, z: 5.1 });
    });

    it.each([-0.01, 0, 2 * Math.PI, 6 * Math.PI, -4 * Math.PI, 100])("keeps heading %d within one turn", (heading) => {
        const spot = toFloorSpot({ x: -0.01, z: 0 }, heading, 0);
        expect(spot.heading).toBeGreaterThanOrEqual(0);
        expect(spot.heading).toBeLessThan(HEADING_STEPS);
        expect(Object.is(spot.x, 0)).toBe(true);
        expect(parse({ type: "floor_move", ...spot }).ok).toBe(true);
    });
});
