import BetterSqlite3 from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { MIGRATIONS, Migration } from "./migrations";

export const IN_MEMORY_DB_PATH = ":memory:";

const CONNECTION_PRAGMAS = [
    "journal_mode = WAL",
    "foreign_keys = ON",
    "synchronous = FULL",
    "busy_timeout = 5000",
] as const;

const CREATE_SCHEMA_MIGRATIONS_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at INTEGER NOT NULL
);
`;

function validateMigrations(migrations: readonly Migration[]): void {
    for (let index = 0; index < migrations.length; index += 1) {
        const expectedVersion = index + 1;
        const migration = migrations[index];
        if (migration.version !== expectedVersion) {
            throw new Error(
                `Invalid migration list: expected version ${expectedVersion} at position ${index}, received ${migration.version}.`,
            );
        }
    }
}

function readAppliedVersions(connection: BetterSqlite3.Database): number[] {
    const rows = connection.prepare("SELECT version FROM schema_migrations ORDER BY version ASC").all() as Array<{
        version: number;
    }>;
    return rows.map((row) => row.version);
}

/**
 * The service's single SQLite connection. Opening it applies connection pragmas and any
 * pending migrations, so callers always see the current schema.
 */
export class GameDatabase {
    /** The underlying connection, for repositories that prepare their own statements. */
    public readonly connection: BetterSqlite3.Database;

    private constructor(connection: BetterSqlite3.Database) {
        this.connection = connection;
    }

    /** Opens (creating if needed) the database at `path` and migrates it. */
    public static open(path: string, migrations: readonly Migration[] = MIGRATIONS): GameDatabase {
        validateMigrations(migrations);

        if (path !== IN_MEMORY_DB_PATH) {
            mkdirSync(dirname(path), { recursive: true });
        }

        const connection = new BetterSqlite3(path);
        try {
            for (const pragma of CONNECTION_PRAGMAS) {
                connection.pragma(pragma);
            }

            connection.exec(CREATE_SCHEMA_MIGRATIONS_SQL);

            const appliedVersions = readAppliedVersions(connection);
            const highestKnownVersion = migrations.length === 0 ? 0 : migrations[migrations.length - 1].version;
            const newestAppliedVersion = appliedVersions.length === 0 ? 0 : appliedVersions[appliedVersions.length - 1];
            if (newestAppliedVersion > highestKnownVersion) {
                throw new Error(
                    `Database schema version ${newestAppliedVersion} is newer than the highest known migration ` +
                        `${highestKnownVersion}; refusing to run against a newer database.`,
                );
            }

            const appliedSet = new Set(appliedVersions);
            const insertMigration = connection.prepare(
                "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            );
            for (const migration of migrations) {
                if (appliedSet.has(migration.version)) {
                    continue;
                }
                const applyMigration = connection.transaction(() => {
                    connection.exec(migration.sql);
                    insertMigration.run(migration.version, migration.name, Date.now());
                });
                applyMigration();
            }

            return new GameDatabase(connection);
        } catch (error) {
            if (connection.open) {
                connection.close();
            }
            throw error;
        }
    }

    /** Runs `fn` in one transaction; a thrown error rolls every write back and is rethrown. */
    public transaction<T>(fn: () => T): T {
        return this.connection.transaction(fn)();
    }

    /** Versions recorded in schema_migrations, ascending. */
    public getAppliedMigrationVersions(): number[] {
        return readAppliedVersions(this.connection);
    }

    /** Closes the connection. Safe to call twice. */
    public close(): void {
        if (this.connection.open) {
            this.connection.close();
        }
    }
}
