// src/multiplayer/__tests__/TableTypes.test.ts
import { Constants } from "../../Constants";
import { chipsToCents } from "../../core/Money";
import { GameResult } from "../../game/GameState";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { ServerShoe } from "../ServerShoe";
import {
    DEFAULT_TABLE_CONFIG,
    LEDGER_ENTRY_ID_SEPARATOR,
    LedgerKind,
    TableRecord,
    buildLedgerEntryId,
    createEmptyTableRecord,
    nextCardId,
    nextDecisionId,
    nextHandId,
    nextRoundId,
    nextSeatId,
} from "../TableTypes";

const LEDGER_KINDS: readonly LedgerKind[] = ["bet", "double", "split", "insurance", "hand_payout", "insurance_payout"];

function makeShoe(): ServerShoe {
    return ServerShoe.fromFixedDraws([]);
}

function makeTable(overrides: { maxSeats?: number } = {}): TableRecord {
    return createEmptyTableRecord("table-1", makeShoe(), overrides);
}

describe("DEFAULT_TABLE_CONFIG", () => {
    it("matches the proposed multiplayer timings and defaults", () => {
        expect(DEFAULT_TABLE_CONFIG).toEqual({
            maxSeats: 7,
            minBetChips: Constants.MIN_BET,
            startingBalanceCents: chipsToCents(Constants.DEFAULT_FUNDS),
            bettingWindowMs: 15_000,
            dealCadenceMs: 120,
            dealBufferMs: 400,
            insuranceWindowMs: 10_000,
            turnTimeoutMs: 15_000,
            settlementDisplayMs: 5_000,
            disconnectGraceMs: 30_000,
            emptyTableCloseMs: 60_000,
            idleMissedWindowsLimit: 2,
            numDecks: Constants.DEFAULT_NUM_DECKS,
            rules: DEFAULT_RULES_CONFIG,
        });
    });

    it("is frozen and reuses the default rules config", () => {
        expect(Object.isFrozen(DEFAULT_TABLE_CONFIG)).toBe(true);
        expect(DEFAULT_TABLE_CONFIG.minBetChips).toBe(10);
        expect(DEFAULT_TABLE_CONFIG.startingBalanceCents).toBe(100_000);
        expect(DEFAULT_TABLE_CONFIG.rules).toBe(DEFAULT_RULES_CONFIG);
    });
});

describe("createEmptyTableRecord", () => {
    it("starts in the Empty phase with sequence zero and no active round", () => {
        const shoe = makeShoe();
        const table = createEmptyTableRecord("table-1", shoe);

        expect(table.tableId).toBe("table-1");
        expect(table.shoe).toBe(shoe);
        expect(table.seq).toBe(0);
        expect(table.phase).toBe("Empty");
        expect(table.roundId).toBeNull();
        expect(table.roundNumber).toBe(0);
        expect(table.phaseDeadlineMs).toBeNull();
        expect(table.emptyCloseTimerId).toBeNull();
        expect(table.emptyCloseDeadlineMs).toBeNull();
        expect(table.dealerCards).toEqual([]);
        expect(table.dealerHoleCardId).toBeNull();
        expect(table.actingSeatIndex).toBeNull();
        expect(table.actingHandId).toBeNull();
    });

    it("creates seven empty seats by default", () => {
        const table = makeTable();

        expect(table.seats).toHaveLength(7);
        expect(table.seats.map((seat) => seat.seatIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        for (const seat of table.seats) {
            expect(seat).toEqual({
                seatIndex: seat.seatIndex,
                seatId: null,
                guestId: null,
                connectionId: null,
                status: "empty",
                isSittingOut: false,
                disconnectedAtMs: null,
                cashierUntilMs: null,
                turnGraceRoundId: null,
                missedBetWindows: 0,
                lastBetChips: 0,
                betDecisionId: null,
                betChips: 0,
                passedThisRound: false,
                insuranceCents: 0,
                insuranceDecision: "ineligible",
                insurancePayoutCents: null,
                hands: [],
            });
        }
    });

    it("supports the six-seat fallback", () => {
        const table = makeTable({ maxSeats: 6 });

        expect(table.config.maxSeats).toBe(6);
        expect(table.seats).toHaveLength(6);
        expect(table.seats.map((seat) => seat.seatIndex)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it("gives each seat its own hands array", () => {
        const table = makeTable();

        table.seats[0].hands.push({
            handId: "h-1",
            cards: [],
            betChips: 0,
            result: GameResult.InProgress,
            isResolved: false,
            isBlackjack: false,
            isSplitAces: false,
            isSplitHand: false,
            isDoubled: false,
            payoutCents: null,
        });

        expect(table.seats[1].hands).toEqual([]);
    });

    it("rejects seat counts other than six or seven", () => {
        expect(() => makeTable({ maxSeats: 5 })).toThrow(RangeError);
        expect(() => makeTable({ maxSeats: 8 })).toThrow(RangeError);
    });

    it("merges config overrides and rules over the defaults", () => {
        const customRules = { ...DEFAULT_RULES_CONFIG, MAX_SPLIT_HANDS: 2, INSURANCE_BET_RATIO: 0.25 };
        const table = createEmptyTableRecord("table-1", makeShoe(), {
            maxSeats: 6,
            bettingWindowMs: 5_000,
            rules: customRules,
        });

        expect(table.config.maxSeats).toBe(6);
        expect(table.config.bettingWindowMs).toBe(5_000);
        expect(table.config.insuranceWindowMs).toBe(DEFAULT_TABLE_CONFIG.insuranceWindowMs);
        expect(table.config.rules).toEqual(customRules);
        expect(table.config.rules).not.toBe(DEFAULT_RULES_CONFIG);
        expect(table.config.rules).not.toBe(customRules);
        expect(Object.isFrozen(table.config)).toBe(true);
        expect(Object.isFrozen(table.config.rules)).toBe(true);
        expect(DEFAULT_TABLE_CONFIG.maxSeats).toBe(7);
    });

    it("starts all sequence counters at one", () => {
        const table = makeTable();

        expect(table.nextCardSeq).toBe(1);
        expect(table.nextHandSeq).toBe(1);
        expect(table.nextSeatSeq).toBe(1);
        expect(table.nextRoundSeq).toBe(1);
        expect(table.nextDecisionSeq).toBe(1);
    });
});

describe("id helpers", () => {
    it("allocates deterministic opaque ids and advances their counters", () => {
        const table = makeTable();

        expect(nextCardId(table)).toBe("c-1");
        expect(nextCardId(table)).toBe("c-2");
        expect(table.nextCardSeq).toBe(3);
        expect(nextHandId(table)).toBe("h-1");
        expect(nextHandId(table)).toBe("h-2");
        expect(table.nextHandSeq).toBe(3);
        expect(nextSeatId(table)).toBe("s-1");
        expect(nextSeatId(table)).toBe("s-2");
        expect(table.nextSeatSeq).toBe(3);
        expect(nextRoundId(table)).toBe("r-1");
        expect(nextRoundId(table)).toBe("r-2");
        expect(table.nextRoundSeq).toBe(3);
        expect(nextDecisionId(table)).toBe("d-1");
        expect(nextDecisionId(table)).toBe("d-2");
        expect(table.nextDecisionSeq).toBe(3);
    });

    it("keeps card ids free of suit and rank text", () => {
        const table = makeTable();

        for (let index = 0; index < 20; index += 1) {
            expect(nextCardId(table)).toMatch(/^c-\d+$/);
        }
    });
});

describe("buildLedgerEntryId", () => {
    const base = {
        tableId: "table-1",
        roundId: "r-1",
        seatId: "s-1",
        handId: "h-1",
        kind: "bet" as LedgerKind,
    };

    it("is deterministic for the same tuple", () => {
        expect(buildLedgerEntryId({ ...base })).toBe(buildLedgerEntryId({ ...base }));
    });

    it("formats the tuple with the reserved separator and leaves null hand ids empty", () => {
        expect(buildLedgerEntryId({ ...base, kind: "insurance", handId: null })).toBe(
            ["table-1", "r-1", "s-1", "", "insurance"].join(LEDGER_ENTRY_ID_SEPARATOR),
        );
    });

    it("changes when any tuple part changes", () => {
        const variants = [
            base,
            { ...base, tableId: "table-2" },
            { ...base, roundId: "r-2" },
            { ...base, seatId: "s-2" },
            { ...base, handId: "h-2" },
            { ...base, handId: null },
            ...LEDGER_KINDS.filter((kind) => kind !== base.kind).map((kind) => ({ ...base, kind })),
        ];
        const ids = variants.map((variant) => buildLedgerEntryId(variant));

        expect(new Set(ids).size).toBe(ids.length);
    });

    it("gives each ledger kind a unique id for the same hand", () => {
        const ids = LEDGER_KINDS.map((kind) => buildLedgerEntryId({ ...base, kind }));

        expect(new Set(ids).size).toBe(LEDGER_KINDS.length);
    });

    it("rejects empty or separator-bearing id parts", () => {
        expect(() => buildLedgerEntryId({ ...base, tableId: "" })).toThrow(RangeError);
        expect(() => buildLedgerEntryId({ ...base, roundId: "" })).toThrow(RangeError);
        expect(() => buildLedgerEntryId({ ...base, seatId: "" })).toThrow(RangeError);
        expect(() => buildLedgerEntryId({ ...base, handId: "" })).toThrow(RangeError);
        expect(() => buildLedgerEntryId({ ...base, tableId: `table${LEDGER_ENTRY_ID_SEPARATOR}1` })).toThrow(
            RangeError,
        );
        expect(() => buildLedgerEntryId({ ...base, handId: `h${LEDGER_ENTRY_ID_SEPARATOR}1` })).toThrow(RangeError);
    });
});
