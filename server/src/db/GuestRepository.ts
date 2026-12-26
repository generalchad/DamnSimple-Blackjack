import { createHash, randomBytes, randomUUID } from "node:crypto";
import type BetterSqlite3 from "better-sqlite3";
import { GameDatabase } from "./Database";

/** Five minutes between online chip resets. */
export const CHIP_RESET_COOLDOWN_MS = 5 * 60 * 1000;
/** Marks a chip reset in the ledger, both as its kind and in place of the table it did not happen at. */
export const CHIP_RESET_LEDGER_KIND = "chip_reset";
/** Marks chips from the Concierge in the ledger. */
export const CONCIERGE_GRANT_KIND = "concierge_grant";
/** Two minutes between Concierge grants. A chip reset starts this wait too, and a grant that of the reset. */
export const CONCIERGE_COOLDOWN_MS = 2 * 60 * 1000;
/** Random bytes in a session token (256 bits). */
export const SESSION_TOKEN_BYTES = 32;
/** Random bytes in a recovery code (256 bits). */
export const RECOVERY_CODE_BYTES = 32;
/** Characters per hyphen-separated group in a displayed recovery code. */
export const RECOVERY_CODE_GROUP_LENGTH = 4;
/** Characters in a canonical recovery code, excluding hyphens. */
export const RECOVERY_CODE_LENGTH = Math.ceil((RECOVERY_CODE_BYTES * 8) / 5);

const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CROCKFORD_PATTERN = /^[0-9A-HJKMNP-TV-Z]+$/;

type PreparedStatement = BetterSqlite3.Statement<unknown[]>;

interface GuestRow {
    guest_id: string;
    balance_cents: number;
    created_at: number;
    last_seen_at: number;
    last_chip_reset_at: number | null;
}

interface SessionRow {
    guest_id: string;
    expires_at: number;
    last_renewed_at: number;
    revoked_at: number | null;
}

interface RecoveryCodeRow {
    guest_id: string;
}

export interface GuestRecord {
    guestId: string;
    balanceCents: number;
    createdAtMs: number;
    lastSeenAtMs: number;
    lastChipResetAtMs: number | null;
}

export interface IssuedSession {
    guest: GuestRecord;
    rawSessionToken: string;
    expiresAtMs: number;
}

export interface ValidatedSession {
    guest: GuestRecord;
    expiresAtMs: number;
    /** True when this call extended the session, so the caller should resend the cookie. */
    renewed: boolean;
}

export interface RedeemedRecovery extends IssuedSession {
    newRecoveryCode: string;
}

export interface ChipResetOptions {
    minBetCents: number;
    resetToCents: number;
    hasActiveWager: boolean;
    cooldownMs?: number;
}

export interface ConciergeGrantOptions {
    /** The guest is eligible while wallet and live bets together are below this. */
    belowCents: number;
    refillToCents: number;
    liveStakeCents: number;
}

interface RefillTerms {
    belowCents: number;
    refillToCents: number;
    cooldownMs: number;
    ledgerKind: typeof CHIP_RESET_LEDGER_KIND | typeof CONCIERGE_GRANT_KIND;
}

export type ChipResetResult =
    | { ok: true; balanceCents: number }
    | { ok: false; reason: "UNKNOWN_GUEST" | "ACTIVE_WAGER" | "NOT_BROKE" }
    | { ok: false; reason: "COOLDOWN"; cooldownEndsAtMs: number };

export interface GuestRepositoryOptions {
    /** How long a session lives without renewal. */
    sessionTtlMs: number;
    /** Clock; defaults to Date.now. Tests inject a simulated clock. */
    now?: () => number;
}

function assertNonNegativeSafeInteger(value: number, name: string): void {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new RangeError(`${name} must be a non-negative safe integer.`);
    }
}

function encodeRecoveryCode(bytes: Uint8Array): string {
    let encoded = "";
    let accumulator = 0;
    let bufferedBits = 0;
    for (const byte of bytes) {
        accumulator = (accumulator << 8) | byte;
        bufferedBits += 8;
        while (bufferedBits >= 5) {
            bufferedBits -= 5;
            encoded += CROCKFORD_ALPHABET[(accumulator >> bufferedBits) & 0x1f];
        }
        accumulator &= (1 << bufferedBits) - 1;
    }
    if (bufferedBits > 0) {
        const index = (accumulator << (5 - bufferedBits)) & 0x1f;
        encoded += CROCKFORD_ALPHABET[index];
    }
    return encoded;
}

function groupRecoveryCode(canonical: string): string {
    const groups: string[] = [];
    for (let offset = 0; offset < canonical.length; offset += RECOVERY_CODE_GROUP_LENGTH) {
        groups.push(canonical.slice(offset, offset + RECOVERY_CODE_GROUP_LENGTH));
    }
    return groups.join("-");
}

/** Formats random bytes as Crockford Base32 in hyphen-separated groups. */
export function formatRecoveryCode(bytes: Uint8Array): string {
    return groupRecoveryCode(encodeRecoveryCode(bytes));
}

/**
 * Normalizes user input to the canonical code: uppercase, hyphens and whitespace removed,
 * Crockford substitutions O->0 and I/L->1. Returns null when any other character is outside
 * the Crockford alphabet or the length is not the expected code length.
 */
export function normalizeRecoveryCode(input: string): string | null {
    const canonical = input
        .toUpperCase()
        .replace(/[\s-]+/g, "")
        .replace(/O/g, "0")
        .replace(/[IL]/g, "1");
    if (canonical.length !== RECOVERY_CODE_LENGTH || !CROCKFORD_PATTERN.test(canonical)) {
        return null;
    }
    return canonical;
}

/**
 * SHA-256 hex digest of a string. Tokens and codes carry 256 random bits, so an unsalted fast
 * hash is enough: it only stops a leaked database from handing out working credentials.
 */
export function sha256Hex(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Online guests, their cookie sessions, recovery codes and chip resets. Raw tokens and codes
 * leave this class once, in a return value; the database keeps only their hashes.
 */
export class GuestRepository {
    private readonly database: GameDatabase;
    private readonly sessionTtlMs: number;
    private readonly now: () => number;

    private readonly insertGuestStatement: PreparedStatement;
    private readonly selectGuestStatement: PreparedStatement;
    private readonly updateGuestLastSeenStatement: PreparedStatement;
    private readonly updateGuestChipResetStatement: PreparedStatement;
    private readonly insertChipResetLedgerEntryStatement: PreparedStatement;
    private readonly insertSessionStatement: PreparedStatement;
    private readonly selectSessionStatement: PreparedStatement;
    private readonly renewSessionStatement: PreparedStatement;
    private readonly revokeSessionStatement: PreparedStatement;
    private readonly revokeGuestSessionsStatement: PreparedStatement;
    private readonly pruneSessionsStatement: PreparedStatement;
    private readonly selectRecoveryCodeByGuestStatement: PreparedStatement;
    private readonly selectRecoveryCodeByHashStatement: PreparedStatement;
    private readonly upsertRecoveryCodeStatement: PreparedStatement;

    public constructor(database: GameDatabase, options: GuestRepositoryOptions) {
        if (!Number.isSafeInteger(options.sessionTtlMs) || options.sessionTtlMs <= 0) {
            throw new RangeError("sessionTtlMs must be a positive safe integer.");
        }
        this.database = database;
        this.sessionTtlMs = options.sessionTtlMs;
        this.now = options.now ?? Date.now;

        const connection = database.connection;
        this.insertGuestStatement = connection.prepare(
            "INSERT INTO guests (guest_id, balance_cents, created_at, last_seen_at, last_chip_reset_at) " +
                "VALUES (?, ?, ?, ?, NULL)",
        );
        this.selectGuestStatement = connection.prepare(
            "SELECT guest_id, balance_cents, created_at, last_seen_at, last_chip_reset_at " +
                "FROM guests WHERE guest_id = ?",
        );
        this.updateGuestLastSeenStatement = connection.prepare("UPDATE guests SET last_seen_at = ? WHERE guest_id = ?");
        this.updateGuestChipResetStatement = connection.prepare(
            "UPDATE guests SET balance_cents = ?, last_chip_reset_at = ? WHERE guest_id = ?",
        );
        this.insertChipResetLedgerEntryStatement = connection.prepare(
            "INSERT INTO ledger_entries (entry_id, guest_id, table_id, round_id, hand_id, kind, delta_cents, " +
                "created_at) VALUES (@entryId, @guestId, @kind, @entryId, NULL, @kind, @deltaCents, @nowMs)",
        );
        this.insertSessionStatement = connection.prepare(
            "INSERT INTO sessions (session_token_hash, guest_id, created_at, expires_at, last_renewed_at, " +
                "revoked_at) VALUES (?, ?, ?, ?, ?, NULL)",
        );
        this.selectSessionStatement = connection.prepare(
            "SELECT guest_id, expires_at, last_renewed_at, revoked_at FROM sessions WHERE session_token_hash = ?",
        );
        this.renewSessionStatement = connection.prepare(
            "UPDATE sessions SET expires_at = ?, last_renewed_at = ? WHERE session_token_hash = ?",
        );
        this.revokeSessionStatement = connection.prepare(
            "UPDATE sessions SET revoked_at = ? WHERE session_token_hash = ? AND revoked_at IS NULL",
        );
        this.revokeGuestSessionsStatement = connection.prepare(
            "UPDATE sessions SET revoked_at = ? WHERE guest_id = ? AND revoked_at IS NULL",
        );
        this.pruneSessionsStatement = connection.prepare(
            "DELETE FROM sessions WHERE revoked_at IS NOT NULL OR expires_at <= ?",
        );
        this.selectRecoveryCodeByGuestStatement = connection.prepare(
            "SELECT guest_id FROM recovery_codes WHERE guest_id = ?",
        );
        this.selectRecoveryCodeByHashStatement = connection.prepare(
            "SELECT guest_id FROM recovery_codes WHERE code_hash = ?",
        );
        this.upsertRecoveryCodeStatement = connection.prepare(
            "INSERT INTO recovery_codes (guest_id, code_hash, created_at, rotated_at) VALUES (?, ?, ?, ?) " +
                "ON CONFLICT(guest_id) DO UPDATE SET code_hash = excluded.code_hash, " +
                "rotated_at = excluded.rotated_at",
        );
    }

    /** Creates a new guest with a starting balance and an active session in one transaction. */
    public createGuestWithSession(startingCents: number): IssuedSession {
        assertNonNegativeSafeInteger(startingCents, "startingCents");
        const guestId = randomUUID();
        const nowMs = this.now();

        return this.database.transaction((): IssuedSession => {
            this.insertGuestStatement.run(guestId, startingCents, nowMs, nowMs);
            const { rawSessionToken, expiresAtMs } = this.issueSession(guestId, nowMs);
            const guest = this.requireGuest(guestId);
            return { guest, rawSessionToken, expiresAtMs };
        });
    }

    /** Returns the guest record, or null when the ID is unknown. */
    public getGuest(guestId: string): GuestRecord | null {
        return this.readGuest(guestId);
    }

    /** Validates a session token, records activity, and extends the session after half its TTL. */
    public validateAndRenewSession(rawSessionToken: string): ValidatedSession | null {
        if (rawSessionToken.length === 0) {
            return null;
        }
        const tokenHash = sha256Hex(rawSessionToken);
        const session = this.selectSessionStatement.get(tokenHash) as SessionRow | undefined;
        const nowMs = this.now();
        if (session === undefined || session.revoked_at !== null || session.expires_at <= nowMs) {
            return null;
        }

        return this.database.transaction((): ValidatedSession => {
            this.updateGuestLastSeenStatement.run(nowMs, session.guest_id);
            let expiresAtMs = session.expires_at;
            let renewed = false;
            if (nowMs - session.last_renewed_at >= this.sessionTtlMs / 2) {
                expiresAtMs = nowMs + this.sessionTtlMs;
                this.renewSessionStatement.run(expiresAtMs, nowMs, tokenHash);
                renewed = true;
            }
            const guest = this.requireGuest(session.guest_id);
            return { guest, expiresAtMs, renewed };
        });
    }

    /** Revokes a session token; unknown tokens are ignored. */
    public revokeSession(rawSessionToken: string): void {
        this.revokeSessionStatement.run(this.now(), sha256Hex(rawSessionToken));
    }

    /** Deletes expired or revoked sessions and returns how many were removed. */
    public pruneExpiredSessions(nowMs: number = this.now()): number {
        return this.pruneSessionsStatement.run(nowMs).changes;
    }

    /** Whether the guest already has a recovery code on file. */
    public hasRecoveryCode(guestId: string): boolean {
        return this.selectRecoveryCodeByGuestStatement.get(guestId) !== undefined;
    }

    /** Replaces the guest's recovery code and returns it once in display form. */
    public generateRecoveryCode(guestId: string): string {
        this.requireGuest(guestId);
        const nowMs = this.now();
        const { canonical, display } = this.createRecoveryCode();
        this.upsertRecoveryCodeStatement.run(guestId, sha256Hex(canonical), nowMs, nowMs);
        return display;
    }

    /** Restores a guest from a recovery code, rotating sessions and the code. */
    public redeemRecoveryCode(rawCode: string): RedeemedRecovery | null {
        const canonical = normalizeRecoveryCode(rawCode);
        if (canonical === null) {
            return null;
        }
        const recoveryCodeRow = this.selectRecoveryCodeByHashStatement.get(sha256Hex(canonical)) as
            RecoveryCodeRow | undefined;
        if (recoveryCodeRow === undefined) {
            return null;
        }
        const guestId = recoveryCodeRow.guest_id;
        const nowMs = this.now();

        return this.database.transaction((): RedeemedRecovery => {
            this.revokeGuestSessionsStatement.run(nowMs, guestId);
            const { rawSessionToken, expiresAtMs } = this.issueSession(guestId, nowMs);
            const { canonical: newCanonical, display: newRecoveryCode } = this.createRecoveryCode();
            this.upsertRecoveryCodeStatement.run(guestId, sha256Hex(newCanonical), nowMs, nowMs);
            this.updateGuestLastSeenStatement.run(nowMs, guestId);
            const guest = this.requireGuest(guestId);
            return { guest, rawSessionToken, expiresAtMs, newRecoveryCode };
        });
    }

    /** Returns when the guest's chip reset cooldown ends, or null when it is not active. */
    public getChipResetCooldownEndsAtMs(guestId: string, cooldownMs?: number): number | null {
        const guest = this.readGuest(guestId);
        if (guest === null || guest.lastChipResetAtMs === null) {
            return null;
        }
        const effectiveCooldownMs = cooldownMs ?? CHIP_RESET_COOLDOWN_MS;
        const cooldownEndsAtMs = guest.lastChipResetAtMs + effectiveCooldownMs;
        return cooldownEndsAtMs <= this.now() ? null : cooldownEndsAtMs;
    }

    /** Resets a broke guest's balance when no wager is active and the cooldown has passed. */
    public resetBrokeGuestChips(guestId: string, options: ChipResetOptions): ChipResetResult {
        assertNonNegativeSafeInteger(options.minBetCents, "minBetCents");
        assertNonNegativeSafeInteger(options.resetToCents, "resetToCents");
        if (options.hasActiveWager && this.readGuest(guestId) !== null) {
            return { ok: false, reason: "ACTIVE_WAGER" };
        }
        return this.refillChips(guestId, {
            belowCents: options.minBetCents,
            refillToCents: options.resetToCents,
            cooldownMs: options.cooldownMs ?? CHIP_RESET_COOLDOWN_MS,
            ledgerKind: CHIP_RESET_LEDGER_KIND,
        });
    }

    /** Refills a guest who is running low, also in the middle of a hand. Bets on the table count as theirs. */
    public grantConciergeChips(guestId: string, options: ConciergeGrantOptions): ChipResetResult {
        assertNonNegativeSafeInteger(options.belowCents, "belowCents");
        assertNonNegativeSafeInteger(options.refillToCents, "refillToCents");
        assertNonNegativeSafeInteger(options.liveStakeCents, "liveStakeCents");
        return this.refillChips(guestId, {
            belowCents: options.belowCents - options.liveStakeCents,
            refillToCents: options.refillToCents,
            cooldownMs: CONCIERGE_COOLDOWN_MS,
            ledgerKind: CONCIERGE_GRANT_KIND,
        });
    }

    /** The ledger records the difference, so that a balance is always the starting chips plus its entries. */
    private refillChips(guestId: string, terms: RefillTerms): ChipResetResult {
        const { belowCents, refillToCents, cooldownMs, ledgerKind } = terms;
        const nowMs = this.now();

        return this.database.transaction((): ChipResetResult => {
            const guest = this.readGuest(guestId);
            if (guest === null) {
                return { ok: false, reason: "UNKNOWN_GUEST" };
            }
            if (guest.balanceCents >= belowCents) {
                return { ok: false, reason: "NOT_BROKE" };
            }
            if (guest.lastChipResetAtMs !== null && nowMs - guest.lastChipResetAtMs < cooldownMs) {
                return {
                    ok: false,
                    reason: "COOLDOWN",
                    cooldownEndsAtMs: guest.lastChipResetAtMs + cooldownMs,
                };
            }
            this.updateGuestChipResetStatement.run(refillToCents, nowMs, guestId);
            this.insertChipResetLedgerEntryStatement.run({
                entryId: randomUUID(),
                guestId,
                kind: ledgerKind,
                deltaCents: refillToCents - guest.balanceCents,
                nowMs,
            });
            return { ok: true, balanceCents: refillToCents };
        });
    }

    private mapGuestRow(row: GuestRow): GuestRecord {
        return {
            guestId: row.guest_id,
            balanceCents: row.balance_cents,
            createdAtMs: row.created_at,
            lastSeenAtMs: row.last_seen_at,
            lastChipResetAtMs: row.last_chip_reset_at,
        };
    }

    private readGuest(guestId: string): GuestRecord | null {
        const row = this.selectGuestStatement.get(guestId) as GuestRow | undefined;
        return row === undefined ? null : this.mapGuestRow(row);
    }

    private requireGuest(guestId: string): GuestRecord {
        const guest = this.readGuest(guestId);
        if (guest === null) {
            throw new Error("Unknown guest");
        }
        return guest;
    }

    private issueSession(guestId: string, nowMs: number): { rawSessionToken: string; expiresAtMs: number } {
        const rawSessionToken = randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
        const expiresAtMs = nowMs + this.sessionTtlMs;
        this.insertSessionStatement.run(sha256Hex(rawSessionToken), guestId, nowMs, expiresAtMs, nowMs);
        return { rawSessionToken, expiresAtMs };
    }

    private createRecoveryCode(): { canonical: string; display: string } {
        const canonical = encodeRecoveryCode(randomBytes(RECOVERY_CODE_BYTES));
        return { canonical, display: groupRecoveryCode(canonical) };
    }
}
