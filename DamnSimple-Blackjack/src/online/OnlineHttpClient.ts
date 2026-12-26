// src/online/OnlineHttpClient.ts

export type RecoveryCodeResult = { ok: true; recoveryCode: string } | { ok: false; error: string };

export type RedeemRecoveryCodeResult =
    | { ok: true; guestId: string; balanceCents: number; newRecoveryCode: string }
    | { ok: false; error: string; retryAfterMs?: number };

export type ChipResetResult =
    { ok: true; balanceCents: number } | { ok: false; error: string; cooldownEndsAtMs?: number };

export interface OnlineSession {
    readonly guestId: string;
    /** Whether the server has a shared casino floor. One from before it does not say. */
    readonly hasFloor: boolean;
}

export type SessionBootstrapResult = ({ ok: true } & OnlineSession) | { ok: false; error: string };

type HttpPostResult =
    | { ok: true; status: number; body: Record<string, unknown> }
    | { ok: false; status: number; error: string; body: Record<string, unknown> | null };

function defaultFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    return globalThis.fetch(input, init);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
    return error instanceof Error && error.message.length > 0 ? error.message : "NETWORK_ERROR";
}

function readErrorCode(body: Record<string, unknown> | null, status: number): string {
    if (body !== null && typeof body.error === "string" && body.error.length > 0) {
        return body.error;
    }
    return `HTTP_${status}`;
}

function readOptionalNumber(body: Record<string, unknown> | null, key: string): number | undefined {
    if (body === null) {
        return undefined;
    }
    const value = body[key];
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Joins a configured service base URL with an absolute API path without producing `//`. */
export function joinServiceUrl(baseUrl: string, path: string): string {
    const trimmedBase = baseUrl.replace(/\/+$/, "");
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return trimmedBase === "" ? normalizedPath : `${trimmedBase}${normalizedPath}`;
}

async function postServiceJson(
    serviceUrl: string,
    path: string,
    body: string,
    fetchFn: typeof fetch,
): Promise<HttpPostResult> {
    let response: Response;
    try {
        response = await fetchFn(joinServiceUrl(serviceUrl, path), {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body,
        });
    } catch (error) {
        return { ok: false, status: 0, error: errorMessage(error), body: null };
    }

    let payload: unknown = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }
    const bodyRecord = isRecord(payload) ? payload : null;

    if (!response.ok) {
        return {
            ok: false,
            status: response.status,
            error: readErrorCode(bodyRecord, response.status),
            body: bodyRecord,
        };
    }
    if (bodyRecord === null) {
        return { ok: false, status: response.status, error: "INVALID_RESPONSE", body: null };
    }
    return { ok: true, status: response.status, body: bodyRecord };
}

/** Creates or renews the guest session cookie and reads the guest it belongs to. */
export async function bootstrapOnlineSession(
    serviceUrl: string,
    fetchFn: typeof fetch = defaultFetch,
): Promise<SessionBootstrapResult> {
    const result = await postServiceJson(serviceUrl, "/api/session", "{}", fetchFn);
    if (!result.ok) {
        return { ok: false, error: result.error };
    }
    const guestId = result.body.guestId;
    if (typeof guestId !== "string" || guestId.length === 0) {
        return { ok: false, error: "INVALID_RESPONSE" };
    }
    return { ok: true, guestId, hasFloor: result.body.hasFloor === true };
}

export async function requestRecoveryCode(
    serviceUrl: string,
    fetchFn: typeof fetch = defaultFetch,
): Promise<RecoveryCodeResult> {
    const result = await postServiceJson(serviceUrl, "/api/recovery/generate", "{}", fetchFn);
    if (!result.ok) {
        return { ok: false, error: result.error };
    }
    const recoveryCode = result.body.recoveryCode;
    if (typeof recoveryCode !== "string" || recoveryCode.length === 0) {
        return { ok: false, error: "INVALID_RESPONSE" };
    }
    return { ok: true, recoveryCode };
}

/** Redeems a recovery code over HTTP only; the response sets the host-only session cookie. */
export async function redeemOnlineRecoveryCode(
    serviceUrl: string,
    recoveryCode: string,
    fetchFn: typeof fetch = defaultFetch,
): Promise<RedeemRecoveryCodeResult> {
    const result = await postServiceJson(serviceUrl, "/api/recovery/redeem", JSON.stringify({ recoveryCode }), fetchFn);
    if (!result.ok) {
        const retryAfterMs = readOptionalNumber(result.body, "retryAfterMs");
        return retryAfterMs === undefined
            ? { ok: false, error: result.error }
            : { ok: false, error: result.error, retryAfterMs };
    }
    const guestId = result.body.guestId;
    const balanceCents = result.body.balanceCents;
    const newRecoveryCode = result.body.newRecoveryCode;
    if (
        typeof guestId !== "string" ||
        guestId.length === 0 ||
        typeof balanceCents !== "number" ||
        typeof newRecoveryCode !== "string" ||
        newRecoveryCode.length === 0
    ) {
        return { ok: false, error: "INVALID_RESPONSE" };
    }
    return { ok: true, guestId, balanceCents, newRecoveryCode };
}

export async function requestOnlineChipReset(
    serviceUrl: string,
    fetchFn: typeof fetch = defaultFetch,
): Promise<ChipResetResult> {
    return requestChips(serviceUrl, "/api/chips/reset", fetchFn);
}

export function requestConciergeGrant(
    serviceUrl: string,
    fetchFn: typeof fetch = defaultFetch,
): Promise<ChipResetResult> {
    return requestChips(serviceUrl, "/api/concierge/grant", fetchFn);
}

async function requestChips(serviceUrl: string, path: string, fetchFn: typeof fetch): Promise<ChipResetResult> {
    const result = await postServiceJson(serviceUrl, path, "{}", fetchFn);
    if (!result.ok) {
        const cooldownEndsAtMs = readOptionalNumber(result.body, "cooldownEndsAtMs");
        return cooldownEndsAtMs === undefined
            ? { ok: false, error: result.error }
            : { ok: false, error: result.error, cooldownEndsAtMs };
    }
    const balanceCents = result.body.balanceCents;
    if (typeof balanceCents !== "number" || !Number.isSafeInteger(balanceCents) || balanceCents < 0) {
        return { ok: false, error: "INVALID_RESPONSE" };
    }
    return { ok: true, balanceCents };
}
