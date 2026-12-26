import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../Database";
import {
    CHIP_RESET_COOLDOWN_MS,
    CONCIERGE_COOLDOWN_MS,
    CHIP_RESET_LEDGER_KIND,
    formatRecoveryCode,
    GuestRepository,
    normalizeRecoveryCode,
    RECOVERY_CODE_BYTES,
    RECOVERY_CODE_GROUP_LENGTH,
    RECOVERY_CODE_LENGTH,
    SESSION_TOKEN_BYTES,
    sha256Hex,
} from "../GuestRepository";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let nowMs = 1_000_000;
const now = () => nowMs;
let database: GameDatabase;
let repository: GuestRepository;

beforeEach(() => {
    nowMs = 1_000_000;
    database = GameDatabase.open(IN_MEMORY_DB_PATH);
    repository = new GuestRepository(database, { sessionTtlMs: SESSION_TTL_MS, now });
});

afterEach(() => {
    database.close();
});

interface SessionDatabaseRow {
    expires_at: number;
    last_renewed_at: number;
    revoked_at: number | null;
}

function readSessionRow(rawToken: string): SessionDatabaseRow | undefined {
    return database.connection
        .prepare("SELECT expires_at, last_renewed_at, revoked_at FROM sessions WHERE session_token_hash = ?")
        .get(sha256Hex(rawToken)) as SessionDatabaseRow | undefined;
}

function countRows(table: "guests" | "sessions" | "recovery_codes"): number {
    const row = database.connection.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
    return row.count;
}

function tableTextValues(table: "guests" | "sessions" | "recovery_codes"): string[] {
    const rows = database.connection.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
    const values: string[] = [];
    for (const row of rows) {
        for (const value of Object.values(row)) {
            if (typeof value === "string") {
                values.push(value);
            }
        }
    }
    return values;
}

function setGuestBalance(guestId: string, balanceCents: number): void {
    database.connection.prepare("UPDATE guests SET balance_cents = ? WHERE guest_id = ?").run(balanceCents, guestId);
}

function readLedger(guestId: string): unknown[] {
    return database.connection
        .prepare(
            "SELECT table_id, hand_id, kind, delta_cents, created_at FROM ledger_entries " +
                "WHERE guest_id = ? ORDER BY created_at",
        )
        .all(guestId);
}

function groupCanonicalCode(canonical: string): string {
    const groups: string[] = [];
    for (let offset = 0; offset < canonical.length; offset += RECOVERY_CODE_GROUP_LENGTH) {
        groups.push(canonical.slice(offset, offset + RECOVERY_CODE_GROUP_LENGTH));
    }
    return groups.join("-");
}

describe("GuestRepository", () => {
    it("creates a guest with a session that expires after the TTL", () => {
        const issued = repository.createGuestWithSession(100_000);

        expect(issued.guest.guestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
        expect(issued.guest).toEqual({
            guestId: issued.guest.guestId,
            balanceCents: 100_000,
            createdAtMs: nowMs,
            lastSeenAtMs: nowMs,
            lastChipResetAtMs: null,
        });
        expect(issued.expiresAtMs).toBe(nowMs + SESSION_TTL_MS);
        expect(Buffer.from(issued.rawSessionToken, "base64url")).toHaveLength(SESSION_TOKEN_BYTES);
    });

    it("stores the session token hash and never the raw token", () => {
        const issued = repository.createGuestWithSession(25000);
        repository.generateRecoveryCode(issued.guest.guestId);

        const rows = database.connection.prepare("SELECT session_token_hash FROM sessions").all() as Array<{
            session_token_hash: string;
        }>;
        expect(rows).toEqual([{ session_token_hash: sha256Hex(issued.rawSessionToken) }]);

        const textValues = [
            ...tableTextValues("guests"),
            ...tableTextValues("sessions"),
            ...tableTextValues("recovery_codes"),
        ];
        expect(textValues.some((value) => value.includes(issued.rawSessionToken))).toBe(false);
    });

    it("creates different ids and tokens for two guests", () => {
        const first = repository.createGuestWithSession(25000);
        const second = repository.createGuestWithSession(25000);

        expect(first.guest.guestId).not.toBe(second.guest.guestId);
        expect(first.rawSessionToken).not.toBe(second.rawSessionToken);
        expect(repository.getGuest("missing-guest")).toBeNull();
    });

    it("rejects invalid starting balances without creating rows", () => {
        for (const balance of [-1, 1.5, Number.NaN]) {
            expect(() => repository.createGuestWithSession(balance)).toThrow(RangeError);
        }

        expect(countRows("guests")).toBe(0);
        expect(countRows("sessions")).toBe(0);
        expect(countRows("recovery_codes")).toBe(0);
    });

    it("rejects invalid session TTLs", () => {
        expect(() => new GuestRepository(database, { sessionTtlMs: 0 })).toThrow(RangeError);
        expect(() => new GuestRepository(database, { sessionTtlMs: -5 })).toThrow(RangeError);
        expect(() => new GuestRepository(database, { sessionTtlMs: 1.5 })).toThrow(RangeError);
        expect(() => new GuestRepository(database, { sessionTtlMs: Number.NaN })).toThrow(RangeError);
    });

    it("validates a session and updates last seen without renewing in the first half of the TTL", () => {
        const issued = repository.createGuestWithSession(25000);
        nowMs += SESSION_TTL_MS / 2 - 1;

        const validated = repository.validateAndRenewSession(issued.rawSessionToken);

        expect(validated).toEqual({
            guest: {
                guestId: issued.guest.guestId,
                balanceCents: 25000,
                createdAtMs: issued.guest.createdAtMs,
                lastSeenAtMs: nowMs,
                lastChipResetAtMs: null,
            },
            expiresAtMs: issued.expiresAtMs,
            renewed: false,
        });
        const sessionRow = readSessionRow(issued.rawSessionToken);
        expect(sessionRow?.expires_at).toBe(issued.expiresAtMs);
        expect(sessionRow?.last_renewed_at).toBe(issued.guest.createdAtMs);
    });

    it("renews a session at half the TTL and stores the new expiry", () => {
        const issued = repository.createGuestWithSession(25000);
        nowMs += SESSION_TTL_MS / 2;

        const validated = repository.validateAndRenewSession(issued.rawSessionToken);

        expect(validated).toMatchObject({
            guest: {
                guestId: issued.guest.guestId,
                lastSeenAtMs: nowMs,
            },
            expiresAtMs: nowMs + SESSION_TTL_MS,
            renewed: true,
        });
        const sessionRow = readSessionRow(issued.rawSessionToken);
        expect(sessionRow?.expires_at).toBe(nowMs + SESSION_TTL_MS);
        expect(sessionRow?.last_renewed_at).toBe(nowMs);
    });

    it("rejects expired, unknown, and empty session tokens", () => {
        const issued = repository.createGuestWithSession(25000);
        nowMs = issued.expiresAtMs;

        expect(repository.validateAndRenewSession(issued.rawSessionToken)).toBeNull();
        expect(repository.validateAndRenewSession("unknown-token")).toBeNull();
        expect(repository.validateAndRenewSession("")).toBeNull();
    });

    it("revokes a session and ignores unknown tokens", () => {
        const issued = repository.createGuestWithSession(25000);

        repository.revokeSession(issued.rawSessionToken);

        expect(repository.validateAndRenewSession(issued.rawSessionToken)).toBeNull();
        expect(readSessionRow(issued.rawSessionToken)?.revoked_at).toBe(nowMs);
        expect(() => repository.revokeSession("unknown-token")).not.toThrow();
    });

    it("prunes only expired or revoked sessions and keeps live ones", () => {
        const expiringSoon = repository.createGuestWithSession(25000);
        const revoked = repository.createGuestWithSession(25000);
        repository.revokeSession(revoked.rawSessionToken);

        nowMs += 1_000;
        const expiresAtBoundary = repository.createGuestWithSession(25000);

        nowMs += 5_000;
        const live = repository.createGuestWithSession(25000);

        // Advance to exact expiry boundary for `expiresAtBoundary` (past `expiringSoon`).
        nowMs = expiresAtBoundary.expiresAtMs;
        expect(repository.pruneExpiredSessions()).toBe(3);

        expect(readSessionRow(expiringSoon.rawSessionToken)).toBeUndefined();
        expect(readSessionRow(revoked.rawSessionToken)).toBeUndefined();
        expect(readSessionRow(expiresAtBoundary.rawSessionToken)).toBeUndefined();
        expect(readSessionRow(live.rawSessionToken)).toBeDefined();
        expect(repository.validateAndRenewSession(live.rawSessionToken)?.guest.guestId).toBe(live.guest.guestId);
        expect(repository.pruneExpiredSessions()).toBe(0);
    });

    it("accepts an explicit cutoff timestamp when pruning sessions", () => {
        const session = repository.createGuestWithSession(25000);

        expect(repository.pruneExpiredSessions(session.expiresAtMs - 1)).toBe(0);
        expect(readSessionRow(session.rawSessionToken)).toBeDefined();

        expect(repository.pruneExpiredSessions(session.expiresAtMs)).toBe(1);
        expect(readSessionRow(session.rawSessionToken)).toBeUndefined();
    });

    it("generates a Crockford recovery code and stores only its hash", () => {
        const issued = repository.createGuestWithSession(25000);
        const guestId = issued.guest.guestId;

        expect(repository.hasRecoveryCode(guestId)).toBe(false);
        const code = repository.generateRecoveryCode(guestId);
        const canonical = code.replace(/-/g, "");

        expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
        expect(canonical).toHaveLength(RECOVERY_CODE_LENGTH);
        const rows = database.connection.prepare("SELECT guest_id, code_hash FROM recovery_codes").all() as Array<{
            guest_id: string;
            code_hash: string;
        }>;
        expect(rows).toEqual([{ guest_id: guestId, code_hash: sha256Hex(canonical) }]);
        expect(repository.hasRecoveryCode(guestId)).toBe(true);
        const storedValues = tableTextValues("recovery_codes");
        expect(storedValues).not.toContain(canonical);
        expect(storedValues).not.toContain(code);
        expect(() => repository.generateRecoveryCode("missing-guest")).toThrow("Unknown guest");
    });

    describe("recovery code format", () => {
        it("normalizes lowercase, spaces, missing hyphens, and ambiguous letters", () => {
            const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
            const canonical = (alphabet + alphabet).slice(0, RECOVERY_CODE_LENGTH);
            const grouped = groupCanonicalCode(canonical);
            const ones = "0".repeat(26) + "1".repeat(26);

            expect(grouped).not.toBe(canonical);
            expect(normalizeRecoveryCode(canonical.toLowerCase())).toBe(canonical);
            expect(normalizeRecoveryCode(canonical.split("").join(" "))).toBe(canonical);
            expect(normalizeRecoveryCode(canonical)).toBe(canonical);
            expect(normalizeRecoveryCode(grouped)).toBe(canonical);
            expect(normalizeRecoveryCode("O".repeat(26) + "i".repeat(13) + "l".repeat(13))).toBe(ones);
            expect(normalizeRecoveryCode("o".repeat(26) + "I".repeat(13) + "L".repeat(13))).toBe(ones);
        });

        it("rejects U, invalid punctuation, and wrong lengths", () => {
            const canonical = "0".repeat(RECOVERY_CODE_LENGTH);

            expect(normalizeRecoveryCode(canonical.slice(0, -1) + "U")).toBeNull();
            expect(normalizeRecoveryCode(canonical.slice(0, -1) + "u")).toBeNull();
            expect(normalizeRecoveryCode(canonical.slice(0, -1) + "!")).toBeNull();
            expect(normalizeRecoveryCode(canonical.slice(0, -1) + ".")).toBeNull();
            expect(normalizeRecoveryCode(canonical.slice(0, -1))).toBeNull();
            expect(normalizeRecoveryCode(canonical + "0")).toBeNull();
            expect(normalizeRecoveryCode("")).toBeNull();
        });

        it("formats zero and all-one bytes as grouped Crockford Base32", () => {
            expect(RECOVERY_CODE_LENGTH).toBe(52);
            const zeroCode = formatRecoveryCode(new Uint8Array(RECOVERY_CODE_BYTES));
            expect(zeroCode).toBe("0000-".repeat(12) + "0000");
            expect(zeroCode.replace(/-/g, "")).toHaveLength(RECOVERY_CODE_LENGTH);

            const oneCode = formatRecoveryCode(new Uint8Array(RECOVERY_CODE_BYTES).fill(0xff));
            expect(oneCode).toBe("ZZZZ-".repeat(12) + "ZZZG");
        });
    });

    it("redeems a recovery code and rotates sessions and the code", () => {
        const created = repository.createGuestWithSession(61700);
        const guestId = created.guest.guestId;
        const oldCode = repository.generateRecoveryCode(guestId);
        const typedCode = oldCode.replace(/-/g, "").toLowerCase();

        const redeemed = repository.redeemRecoveryCode(typedCode);

        expect(redeemed?.guest.guestId).toBe(guestId);
        expect(redeemed?.guest.balanceCents).toBe(61700);
        expect(redeemed?.expiresAtMs).toBe(nowMs + SESSION_TTL_MS);
        expect(redeemed?.rawSessionToken).not.toBe(created.rawSessionToken);
        expect(redeemed?.newRecoveryCode).not.toBe(oldCode);

        expect(repository.validateAndRenewSession(created.rawSessionToken)).toBeNull();
        const validatedNew = repository.validateAndRenewSession(redeemed?.rawSessionToken ?? "");
        expect(validatedNew?.guest.guestId).toBe(guestId);
        expect(repository.redeemRecoveryCode(oldCode)).toBeNull();
        const redeemedAgain = repository.redeemRecoveryCode(redeemed?.newRecoveryCode ?? "");
        expect(redeemedAgain?.guest.guestId).toBe(guestId);
        expect(redeemedAgain?.guest.balanceCents).toBe(61700);
    });

    it("returns null for garbage or unknown recovery codes without changing row counts", () => {
        const created = repository.createGuestWithSession(61700);
        repository.generateRecoveryCode(created.guest.guestId);
        const countsBefore = {
            guests: countRows("guests"),
            sessions: countRows("sessions"),
            recoveryCodes: countRows("recovery_codes"),
        };

        expect(repository.redeemRecoveryCode("not a recovery code")).toBeNull();
        expect(repository.redeemRecoveryCode("")).toBeNull();
        expect(repository.redeemRecoveryCode("0".repeat(RECOVERY_CODE_LENGTH))).toBeNull();

        expect({
            guests: countRows("guests"),
            sessions: countRows("sessions"),
            recoveryCodes: countRows("recovery_codes"),
        }).toEqual(countsBefore);
    });

    it("resets broke guest chips with a five-minute cooldown", () => {
        expect(CHIP_RESET_COOLDOWN_MS).toBe(300_000);
        const created = repository.createGuestWithSession(100_000);
        const guestId = created.guest.guestId;

        expect(
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: 10000,
                resetToCents: 100_000,
                hasActiveWager: false,
            }),
        ).toEqual({ ok: false, reason: "NOT_BROKE" });

        expect(
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: 150_000,
                resetToCents: 100_000,
                hasActiveWager: true,
            }),
        ).toEqual({ ok: false, reason: "ACTIVE_WAGER" });

        expect(
            repository.resetBrokeGuestChips("missing-guest", {
                minBetCents: 10000,
                resetToCents: 100_000,
                hasActiveWager: false,
            }),
        ).toEqual({ ok: false, reason: "UNKNOWN_GUEST" });

        expect(repository.getChipResetCooldownEndsAtMs(guestId)).toBeNull();
        expect(repository.getChipResetCooldownEndsAtMs("missing-guest")).toBeNull();

        setGuestBalance(guestId, 5000);
        const firstResetAtMs = nowMs;
        expect(
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: 10000,
                resetToCents: 100_000,
                hasActiveWager: false,
            }),
        ).toEqual({ ok: true, balanceCents: 100_000 });
        expect(repository.getGuest(guestId)?.balanceCents).toBe(100_000);
        expect(repository.getGuest(guestId)?.lastChipResetAtMs).toBe(firstResetAtMs);

        setGuestBalance(guestId, 5000);
        nowMs = firstResetAtMs + CHIP_RESET_COOLDOWN_MS - 1;
        expect(
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: 10000,
                resetToCents: 100_000,
                hasActiveWager: false,
            }),
        ).toEqual({
            ok: false,
            reason: "COOLDOWN",
            cooldownEndsAtMs: firstResetAtMs + 300000,
        });
        expect(repository.getChipResetCooldownEndsAtMs(guestId)).toBe(firstResetAtMs + 300000);

        nowMs = firstResetAtMs + CHIP_RESET_COOLDOWN_MS;
        expect(repository.getChipResetCooldownEndsAtMs(guestId)).toBeNull();
        setGuestBalance(guestId, 2500);
        expect(
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: 10000,
                resetToCents: 100_000,
                hasActiveWager: false,
            }),
        ).toEqual({ ok: true, balanceCents: 100_000 });
        expect(repository.getChipResetCooldownEndsAtMs(guestId)).toBe(nowMs + CHIP_RESET_COOLDOWN_MS);

        nowMs += CHIP_RESET_COOLDOWN_MS;
        expect(repository.getChipResetCooldownEndsAtMs(guestId)).toBeNull();
    });

    it("refills a low guest at the Concierge during a hand, counting their bets", () => {
        const { guestId } = repository.createGuestWithSession(100_000).guest;
        const grant = (liveStakeCents: number, id = guestId) =>
            repository.grantConciergeChips(id, { belowCents: 10_000, refillToCents: 100_000, liveStakeCents });

        expect(grant(0, "missing-guest")).toEqual({ ok: false, reason: "UNKNOWN_GUEST" });
        setGuestBalance(guestId, 0);
        expect(grant(10_000)).toEqual({ ok: false, reason: "NOT_BROKE" });
        expect(grant(50_000)).toEqual({ ok: false, reason: "NOT_BROKE" });
        const grantedAtMs = nowMs;
        expect(grant(9_999)).toEqual({ ok: true, balanceCents: 100_000 });

        setGuestBalance(guestId, 0);
        const cooldownEndsAtMs = grantedAtMs + CONCIERGE_COOLDOWN_MS;
        expect(grant(0)).toEqual({ ok: false, reason: "COOLDOWN", cooldownEndsAtMs });
        expect(repository.getChipResetCooldownEndsAtMs(guestId, CONCIERGE_COOLDOWN_MS)).toBe(cooldownEndsAtMs);
        nowMs = cooldownEndsAtMs;
        expect(grant(0)).toEqual({ ok: true, balanceCents: 100_000 });
    });

    it("records each chip reset in the ledger, and nothing for a refused one", () => {
        const { guestId } = repository.createGuestWithSession(100_000).guest;
        const reset = (hasActiveWager = false) =>
            repository.resetBrokeGuestChips(guestId, { minBetCents: 1000, resetToCents: 100_000, hasActiveWager });
        const entry = (deltaCents: number, createdAt: number) => ({
            table_id: CHIP_RESET_LEDGER_KIND,
            hand_id: null,
            kind: CHIP_RESET_LEDGER_KIND,
            delta_cents: deltaCents,
            created_at: createdAt,
        });

        expect(reset().ok).toBe(false);
        setGuestBalance(guestId, 550);
        expect(reset(true).ok).toBe(false);
        expect(readLedger(guestId)).toEqual([]);

        const firstResetAtMs = nowMs;
        expect(reset().ok).toBe(true);
        setGuestBalance(guestId, 0);
        expect(reset()).toMatchObject({ ok: false, reason: "COOLDOWN" });
        expect(readLedger(guestId)).toEqual([entry(99_450, firstResetAtMs)]);

        nowMs += CHIP_RESET_COOLDOWN_MS;
        expect(reset().ok).toBe(true);
        expect(readLedger(guestId)).toEqual([entry(99_450, firstResetAtMs), entry(100_000, nowMs)]);
    });

    it("leaves the balance alone when the ledger entry cannot be written", () => {
        const { guestId } = repository.createGuestWithSession(0).guest;
        database.connection.exec(
            "CREATE TRIGGER refuse_entries BEFORE INSERT ON ledger_entries BEGIN SELECT RAISE(ABORT, 'refused'); END",
        );
        expect(() =>
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: 1000,
                resetToCents: 100_000,
                hasActiveWager: false,
            }),
        ).toThrow("refused");
        expect(repository.getGuest(guestId)).toMatchObject({ balanceCents: 0, lastChipResetAtMs: null });
    });

    it("rejects invalid chip reset amounts", () => {
        const created = repository.createGuestWithSession(0);
        const guestId = created.guest.guestId;

        expect(() =>
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: -50,
                resetToCents: 5000,
                hasActiveWager: false,
            }),
        ).toThrow(RangeError);
        expect(() =>
            repository.resetBrokeGuestChips(guestId, {
                minBetCents: 5000,
                resetToCents: 1.5,
                hasActiveWager: false,
            }),
        ).toThrow(RangeError);
    });

    it("persists guests, sessions, and recovery codes across a database reopen", () => {
        const directory = mkdtempSync(join(tmpdir(), "dsb-guest-repo-"));
        const databasePath = join(directory, "guests.sqlite");
        let fileDatabase: GameDatabase | null = null;
        try {
            fileDatabase = GameDatabase.open(databasePath);
            const firstRepository = new GuestRepository(fileDatabase, { sessionTtlMs: SESSION_TTL_MS, now });
            const created = firstRepository.createGuestWithSession(75000);
            const code = firstRepository.generateRecoveryCode(created.guest.guestId);
            fileDatabase.close();
            fileDatabase = null;

            fileDatabase = GameDatabase.open(databasePath);
            const secondRepository = new GuestRepository(fileDatabase, { sessionTtlMs: SESSION_TTL_MS, now });
            const validated = secondRepository.validateAndRenewSession(created.rawSessionToken);
            expect(validated?.guest.guestId).toBe(created.guest.guestId);
            expect(validated?.guest.balanceCents).toBe(75000);
            const redeemed = secondRepository.redeemRecoveryCode(code);
            expect(redeemed?.guest.guestId).toBe(created.guest.guestId);
            expect(redeemed?.guest.balanceCents).toBe(75000);
            fileDatabase.close();
            fileDatabase = null;
        } finally {
            fileDatabase?.close();
            rmSync(directory, { recursive: true, force: true });
        }
    });
});
