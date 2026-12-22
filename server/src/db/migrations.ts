/** One forward-only schema change. Versions start at 1 and increase by 1 with no gaps. */
export interface Migration {
    readonly version: number;
    readonly name: string;
    readonly sql: string;
}

const INITIAL_SCHEMA_SQL = `
CREATE TABLE guests (
    guest_id TEXT PRIMARY KEY,
    balance_half_chips INTEGER NOT NULL CHECK (balance_half_chips >= 0),
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    last_chip_reset_at INTEGER
);

CREATE TABLE sessions (
    session_token_hash TEXT PRIMARY KEY,
    guest_id TEXT NOT NULL REFERENCES guests(guest_id),
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_renewed_at INTEGER NOT NULL,
    revoked_at INTEGER
);

CREATE TABLE recovery_codes (
    guest_id TEXT PRIMARY KEY REFERENCES guests(guest_id),
    code_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    rotated_at INTEGER NOT NULL
);

CREATE TABLE tables (
    table_id TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    seq INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE ledger_entries (
    entry_id TEXT PRIMARY KEY,
    guest_id TEXT NOT NULL REFERENCES guests(guest_id),
    table_id TEXT NOT NULL,
    round_id TEXT NOT NULL,
    hand_id TEXT,
    kind TEXT NOT NULL,
    delta_half_chips INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE processed_requests (
    request_id TEXT PRIMARY KEY,
    guest_id TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX idx_sessions_guest_id ON sessions(guest_id);
CREATE INDEX idx_ledger_entries_guest_created ON ledger_entries(guest_id, created_at);
CREATE INDEX idx_processed_requests_created ON processed_requests(created_at);
`;

const SCOPE_PROCESSED_REQUESTS_BY_GUEST_SQL = `
CREATE TABLE processed_requests_new (
    request_id TEXT NOT NULL,
    guest_id TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (guest_id, request_id)
);

INSERT INTO processed_requests_new (request_id, guest_id, response_json, created_at)
SELECT request_id, guest_id, response_json, created_at FROM processed_requests;

DROP TABLE processed_requests;

ALTER TABLE processed_requests_new RENAME TO processed_requests;

CREATE INDEX idx_processed_requests_created ON processed_requests(created_at);
`;

const COUNT_MONEY_IN_CENTS_SQL = `
ALTER TABLE guests RENAME COLUMN balance_half_chips TO balance_cents;
UPDATE guests SET balance_cents = balance_cents * 50;

ALTER TABLE ledger_entries RENAME COLUMN delta_half_chips TO delta_cents;
UPDATE ledger_entries SET delta_cents = delta_cents * 50;
`;

/**
 * Every schema migration in apply order. Never edit a shipped migration; add a new one.
 * The SQL lives in TypeScript rather than `.sql` files because `tsc` copies only compiled
 * code into `dist/`, so the built service would not find separate SQL files.
 */
export const MIGRATIONS: readonly Migration[] = Object.freeze([
    { version: 1, name: "initial", sql: INITIAL_SCHEMA_SQL },
    { version: 2, name: "processed_requests_per_guest", sql: SCOPE_PROCESSED_REQUESTS_BY_GUEST_SQL },
    { version: 3, name: "count_money_in_cents", sql: COUNT_MONEY_IN_CENTS_SQL },
]);
