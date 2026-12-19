import BetterSqlite3 from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { existsSync, linkSync, lstatSync, mkdirSync, realpathSync, statSync, unlinkSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export interface BackupResult {
    sourcePath: string;
    destPath: string;
    integrityCheck: string;
}

const USAGE = "Usage: backup-db --db <sourcePath> --out <destPath> (--db defaults to DB_PATH).";

interface IntegrityCheckRow {
    integrity_check: string;
}

function verifyIntegrity(databasePath: string): string {
    const connection = new BetterSqlite3(databasePath, { readonly: true, fileMustExist: true });
    try {
        const rows = connection.prepare("PRAGMA integrity_check").all() as IntegrityCheckRow[];
        const firstRow = rows[0];
        if (rows.length !== 1 || firstRow === undefined || firstRow.integrity_check !== "ok") {
            const details = rows.map((row) => row.integrity_check).join("; ");
            throw new Error(
                `Backup integrity check failed for ${databasePath}: ${details.length > 0 ? details : "no rows returned"}`,
            );
        }
        return firstRow.integrity_check;
    } finally {
        connection.close();
    }
}

function entryExists(targetPath: string): boolean {
    try {
        lstatSync(targetPath);
        return true;
    } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return false;
        }
        throw error;
    }
}

function normalizeForComparison(targetPath: string): string {
    return process.platform === "win32" ? targetPath.toLowerCase() : targetPath;
}

function removeTempFileIfPresent(targetPath: string): void {
    try {
        unlinkSync(targetPath);
    } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
            throw error;
        }
    }
}

function isSameTargetPath(sourcePath: string, destPath: string): boolean {
    if (normalizeForComparison(sourcePath) === normalizeForComparison(destPath)) {
        return true;
    }
    if (!existsSync(sourcePath)) {
        return false;
    }
    const realSource = realpathSync(sourcePath);
    const destParent = dirname(destPath);
    if (!existsSync(destParent)) {
        return false;
    }
    const canonicalDest = join(realpathSync(destParent), basename(destPath));
    return normalizeForComparison(realSource) === normalizeForComparison(canonicalDest);
}

/**
 * Copies a SQLite database with SQLite's online backup API, so a live WAL database is captured
 * as one consistent snapshot instead of by copying raw database and sidecar files.
 */
export async function backupDatabase(sourcePath: string, destPath: string): Promise<BackupResult> {
    if (sourcePath.trim().length === 0) {
        throw new Error("sourcePath must not be empty.");
    }
    if (destPath.trim().length === 0) {
        throw new Error("destPath must not be empty.");
    }

    const resolvedSourcePath = resolve(sourcePath);
    const resolvedDestPath = resolve(destPath);
    if (isSameTargetPath(resolvedSourcePath, resolvedDestPath)) {
        throw new Error("Source and destination paths must differ; a database cannot be backed up onto itself.");
    }
    if (!existsSync(resolvedSourcePath)) {
        throw new Error(`Source database not found: ${resolvedSourcePath}`);
    }
    if (!statSync(resolvedSourcePath).isFile()) {
        throw new Error(`Source database path is not a file: ${resolvedSourcePath}`);
    }
    if (entryExists(resolvedDestPath)) {
        throw new Error(`Destination already exists; refusing to overwrite: ${resolvedDestPath}`);
    }

    const destDir = dirname(resolvedDestPath);
    mkdirSync(destDir, { recursive: true });
    if (isSameTargetPath(resolvedSourcePath, resolvedDestPath)) {
        throw new Error("Source and destination paths must differ; a database cannot be backed up onto itself.");
    }

    // Stage in the destination directory so publishing via hard link stays atomic and never
    // overwrites an existing file or leaves a corrupt partial backup at destPath.
    const tempDestPath = join(destDir, `.${basename(resolvedDestPath)}.tmp-${process.pid}-${randomUUID()}`);
    let integrityCheck = "";
    try {
        // WAL mode still needs readable/creatable -shm sidecar state in the source directory;
        // never use immutable=1 for a live database because it ignores uncheckpointed WAL frames.
        const source = new BetterSqlite3(resolvedSourcePath, { readonly: true, fileMustExist: true });
        try {
            await source.backup(tempDestPath);
        } finally {
            source.close();
        }

        integrityCheck = verifyIntegrity(tempDestPath);
        linkSync(tempDestPath, resolvedDestPath);
    } finally {
        removeTempFileIfPresent(tempDestPath);
        removeTempFileIfPresent(`${tempDestPath}-wal`);
        removeTempFileIfPresent(`${tempDestPath}-shm`);
    }

    return { sourcePath: resolvedSourcePath, destPath: resolvedDestPath, integrityCheck };
}

export function parseBackupArgs(
    argv: readonly string[],
    env: NodeJS.ProcessEnv = process.env,
): { dbPath: string; outPath: string } {
    let dbPath: string | undefined;
    let outPath: string | undefined;

    for (let index = 0; index < argv.length; index += 1) {
        const flag = argv[index];
        if (flag !== "--db" && flag !== "--out") {
            throw new Error(`Unknown argument. ${USAGE}`);
        }
        const value = argv.at(index + 1);
        if (value === undefined || value.trim().length === 0 || value.startsWith("--")) {
            throw new Error(`Missing value for ${flag}. ${USAGE}`);
        }
        index += 1;
        if (flag === "--db") {
            dbPath = value;
        } else {
            outPath = value;
        }
    }

    const effectiveDbPath = dbPath ?? env.DB_PATH;
    if (effectiveDbPath === undefined || effectiveDbPath.trim().length === 0) {
        throw new Error(`Missing --db path and DB_PATH is not set. ${USAGE}`);
    }
    if (outPath === undefined) {
        throw new Error(`Missing required --out path. ${USAGE}`);
    }
    return { dbPath: effectiveDbPath, outPath };
}

async function main(): Promise<void> {
    const { dbPath, outPath } = parseBackupArgs(process.argv.slice(2));
    const result = await backupDatabase(dbPath, outPath);
    console.log(JSON.stringify(result));
}

if (require.main === module) {
    main().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(message);
        process.exitCode = 1;
    });
}
