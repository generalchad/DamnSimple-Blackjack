import { isRoomNumber, TablePlace } from "./FloorProtocol";

/** Strict readers for saved tables. Each one throws and names the field that is wrong. */

export function invalid(path: string, message: string): never {
    throw new Error(`Invalid table snapshot at ${path}: ${message}`);
}

export function readObject(value: unknown, path: string): Record<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        invalid(path, "expected an object.");
    }
    return value as Record<string, unknown>;
}

export function readString(value: unknown, path: string): string {
    if (typeof value !== "string" || value.length === 0) {
        invalid(path, "expected a non-empty string.");
    }
    return value;
}

export function readBoolean(value: unknown, path: string): boolean {
    if (typeof value !== "boolean") {
        invalid(path, "expected a boolean.");
    }
    return value;
}

export function readFiniteNumber(value: unknown, path: string): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        invalid(path, "expected a finite number.");
    }
    return value;
}

export function readNonNegativeNumber(value: unknown, path: string): number {
    const number = readFiniteNumber(value, path);
    if (number < 0) {
        invalid(path, "expected a non-negative number.");
    }
    return number;
}

export function readInteger(value: unknown, path: string): number {
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
        invalid(path, "expected a safe integer.");
    }
    return value;
}

export function readNonNegativeInteger(value: unknown, path: string): number {
    const number = readInteger(value, path);
    if (number < 0) {
        invalid(path, "expected a non-negative integer.");
    }
    return number;
}

export function readPositiveInteger(value: unknown, path: string): number {
    const number = readInteger(value, path);
    if (number <= 0) {
        invalid(path, "expected a positive integer.");
    }
    return number;
}

export function readNullable<T>(value: unknown, path: string, read: (v: unknown, p: string) => T): T | null {
    return value === null ? null : read(value, path);
}

export function readArray<T>(value: unknown, path: string, read: (v: unknown, p: string) => T): T[] {
    if (!Array.isArray(value)) {
        invalid(path, "expected an array.");
    }
    return (value as unknown[]).map((entry, index) => read(entry, `${path}[${index}]`));
}

export function readOneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
    if (typeof value !== "string" || !allowed.includes(value as T)) {
        invalid(path, `expected one of ${allowed.join(", ")}.`);
    }
    return value as T;
}

export function readPlace(value: unknown, path: string): TablePlace {
    const record = readObject(value, path);
    if (!isRoomNumber(record.room)) {
        invalid(`${path}.room`, "expected a room number.");
    }
    return { room: record.room, stationId: readString(record.stationId, `${path}.stationId`) };
}
