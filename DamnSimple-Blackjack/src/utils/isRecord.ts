/** Whether a value is a plain object whose fields can be looked at, as anything read from a save must be checked. */
export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
