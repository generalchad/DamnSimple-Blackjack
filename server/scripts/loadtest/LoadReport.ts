export interface Percentiles {
    readonly count: number;
    readonly p50: number;
    readonly p95: number;
    readonly p99: number;
    readonly max: number;
}

/** Figures only the process that runs the server can read; null against a remote target. */
export interface ServerMetrics {
    readonly sqliteTransactionMs: Percentiles;
    /** Includes the bots, which share the process, so it overstates what the server needs. */
    readonly baselineRssMb: number;
    readonly peakRssMb: number;
    readonly mbPerActiveTable: number;
}

/** What the shared floor cost while the tables were in play. */
export interface FloorReport {
    readonly walkers: number;
    /** Walkers the floor had no room for. */
    readonly refused: number;
    readonly updates: number;
    readonly kbPerSecondEach: number;
    readonly echoLatencyMs: Percentiles;
}

export interface LoadTestReport {
    readonly ok: boolean;
    readonly failures: readonly string[];
    readonly mode: "in-process" | "target";
    readonly clients: number;
    readonly rounds: number;
    readonly maxTables: number;
    readonly disconnectRate: number;
    readonly speed: number;
    readonly playSeconds: number;
    readonly actions: Readonly<Record<string, number>>;
    readonly actionErrors: Readonly<Record<string, number>>;
    readonly ackLatencyMs: Percentiles;
    readonly settledRounds: number;
    readonly missedSettlements: number;
    readonly disconnects: number;
    readonly reconnects: number;
    readonly wentBroke: number;
    readonly tablesOpened: number;
    readonly peakTables: number;
    readonly tableBusyCheck: "passed" | "failed" | "skipped";
    /** Null when the run failed before the tables could close. */
    readonly finalTables: number | null;
    /** Null when nobody walked, or the server has no shared floor. */
    readonly floor: FloorReport | null;
    readonly server: ServerMetrics | null;
}

const EMPTY_PERCENTILES: Percentiles = { count: 0, p50: 0, p95: 0, p99: 0, max: 0 };

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Nearest-rank percentiles, rounded to two decimals. */
export function summarize(samples: readonly number[]): Percentiles {
    if (samples.length === 0) {
        return EMPTY_PERCENTILES;
    }
    const sorted = [...samples].sort((left, right) => left - right);
    const at = (percent: number): number => round(sorted[Math.ceil((percent / 100) * sorted.length) - 1]);
    return { count: sorted.length, p50: at(50), p95: at(95), p99: at(99), max: at(100) };
}

function describeCounts(counts: Readonly<Record<string, number>>): string {
    const entries = Object.entries(counts);
    return entries.length === 0 ? "none" : entries.map(([name, count]) => `${name} ${count}`).join(", ");
}

function describePercentiles(values: Percentiles): string {
    return `p50 ${values.p50}, p95 ${values.p95}, p99 ${values.p99}, max ${values.max} (${values.count} samples)`;
}

/** Lays the report out as an aligned two-column table for a terminal. */
export function formatReport(report: LoadTestReport): string {
    const rows: Array<[string, string]> = [
        ["Result", report.ok ? "PASS" : "FAIL"],
        ["Server", report.mode],
        [
            "Clients x rounds",
            `${report.clients} x ${report.rounds} in ${report.playSeconds} s at ${report.speed}x speed`,
        ],
        ["Action ack ms", describePercentiles(report.ackLatencyMs)],
        ["Actions", describeCounts(report.actions)],
        ["Action errors", describeCounts(report.actionErrors)],
        ["Settlements", `${report.settledRounds} checked, ${report.missedSettlements} missed while offline`],
        ["Disconnects", `${report.disconnects} dropped, ${report.reconnects} back in the same seat`],
        ["Out of chips", String(report.wentBroke)],
        [
            "Tables",
            `${report.tablesOpened} opened, ${report.peakTables} at peak, ${report.finalTables ?? "unknown"} at the end`,
        ],
        ["TABLE_BUSY check", report.tableBusyCheck],
    ];
    if (report.floor !== null) {
        const { walkers, refused, updates, kbPerSecondEach, echoLatencyMs } = report.floor;
        rows.push(
            [
                "Floor",
                `${walkers} walkers, ${refused} refused, ${updates} updates, ${kbPerSecondEach} kB/s to each walker`,
            ],
            ["Floor step ms", describePercentiles(echoLatencyMs)],
        );
    }
    if (report.server !== null) {
        const { sqliteTransactionMs, baselineRssMb, peakRssMb, mbPerActiveTable } = report.server;
        rows.push(
            ["SQLite write ms", describePercentiles(sqliteTransactionMs)],
            ["Memory (with bots)", `${baselineRssMb} MB idle, ${peakRssMb} MB peak, ${mbPerActiveTable} MB per table`],
        );
    }
    const width = Math.max(...rows.map(([label]) => label.length));
    const lines = rows.map(([label, value]) => `${label.padEnd(width)}  ${value}`);
    return [...lines, ...report.failures.map((failure) => `  - ${failure}`)].join("\n");
}
