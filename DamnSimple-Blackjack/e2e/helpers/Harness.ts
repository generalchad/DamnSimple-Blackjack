import { ChildProcess, execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";

const CLIENT_ROOT = resolve(__dirname, "..", "..");
const SERVER_ROOT = resolve(CLIENT_ROOT, "..", "server");
const SCRATCH_ROOT = join(SERVER_ROOT, "tmp");
const LOOPBACK = "127.0.0.1";
const READY_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 200;
const LOG_BUFFER_LINES = 60;
const WEBPACK_READY_LINE = "DSB_WEBPACK_READY";
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";

export interface HealthzResponse {
    status: string;
    protocolVersion: number;
    activeTables: number;
}

export interface StackOptions {
    /** Defaults to 2 so a third table is refused. */
    readonly maxTables?: number;
    readonly maxSeats?: 6 | 7;
    /** `"/"` turns online play on at the page's origin; `""` turns it off. */
    readonly multiplayerUrl?: string;
    /** Cards dealt first, in deal order, by the first server process. */
    readonly shoeCards?: readonly string[] | undefined;
    /** The faces of the first dice thrown, one die after the other, by the first server process. */
    readonly dice?: readonly number[] | undefined;
    /** False leaves the port free, to exercise a service outage. */
    readonly startServer?: boolean;
    /** The text of a casino map to edit, in place of the real one. */
    readonly casinoMap?: string;
}

let sharedBuildDir: string | null = null;
const scratchDirsToRemove = new Set<string>();

function sleep(ms: number): Promise<void> {
    return new Promise((done) => setTimeout(done, ms));
}

function removeDirectory(directory: string): void {
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

process.on("exit", () => {
    for (const directory of scratchDirsToRemove) {
        try {
            removeDirectory(directory);
        } catch {
            // A locked scratch folder under server/tmp is ignored by git and safe to leave.
        }
    }
});

/** Browsers and Node's `fetch` refuse some ports, such as 5061. This is the highest of them. */
const HIGHEST_REFUSED_PORT = 10_080;

/** Asks the OS for a free loopback port, so no run ever touches 3001 or 5555. */
export async function allocateFreePort(): Promise<number> {
    // Windows can hand out any port from 1024 up.
    for (;;) {
        const port = await probeFreePort();
        if (port > HIGHEST_REFUSED_PORT) {
            return port;
        }
    }
}

function probeFreePort(): Promise<number> {
    return new Promise((resolvePort, reject) => {
        const probe = createServer();
        probe.once("error", reject);
        probe.listen(0, LOOPBACK, () => {
            const address = probe.address();
            if (address === null || typeof address === "string") {
                probe.close();
                reject(new Error("Could not read the probe port."));
                return;
            }
            probe.close(() => resolvePort(address.port));
        });
    });
}

/** Stops a process and everything it started. */
export function killProcessTree(child: ChildProcess): Promise<void> {
    return new Promise((done) => {
        if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) {
            done();
            return;
        }
        child.once("exit", () => done());
        if (process.platform === "win32") {
            try {
                execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
            } catch {
                // The process may already be gone.
            }
            return;
        }
        child.kill("SIGTERM");
        setTimeout(() => child.kill("SIGKILL"), 3000).unref();
    });
}

/** Compiles `server/` once per test process into an ignored scratch folder. */
export function ensureServerBuild(): string {
    if (sharedBuildDir !== null) {
        return sharedBuildDir;
    }
    const buildRoot = join(SCRATCH_ROOT, `mp-e2e-build-${process.pid}-${randomUUID().slice(0, 8)}`);
    const outDir = join(buildRoot, "out");
    mkdirSync(buildRoot, { recursive: true });
    scratchDirsToRemove.add(buildRoot);
    try {
        execFileSync(NPM, ["run", "build", "--", "--outDir", outDir], {
            cwd: SERVER_ROOT,
            stdio: "pipe",
            shell: process.platform === "win32",
        });
    } catch (error) {
        const output = error instanceof Error && "stdout" in error ? String((error as { stdout: unknown }).stdout) : "";
        throw new Error(`Server build failed.\n${output}`);
    }
    sharedBuildDir = outDir;
    return outDir;
}

interface ManagedProcess {
    readonly child: ChildProcess;
    readonly logs: string[];
}

function spawnManaged(command: string, args: string[], env: NodeJS.ProcessEnv, cwd: string): ManagedProcess {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const logs: string[] = [];
    const collect = (chunk: Buffer): void => {
        for (const line of chunk.toString("utf8").split(/\r?\n/)) {
            if (line.length > 0) {
                logs.push(line);
                if (logs.length > LOG_BUFFER_LINES) {
                    logs.shift();
                }
            }
        }
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    return { child, logs };
}

async function waitFor(check: () => Promise<boolean>, label: string, logs: () => string): Promise<void> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (await check().catch(() => false)) {
            return;
        }
        await sleep(POLL_INTERVAL_MS);
    }
    throw new Error(`${label} was not ready within ${READY_TIMEOUT_MS} ms.\n${logs()}`);
}

/**
 * One test's service, database and dev server on loopback ports of its own. Cleanup stops
 * only the processes and removes only the scratch folder that this stack created.
 */
export class LocalMultiplayerStack {
    public readonly clientPort: number;
    public readonly serverPort: number;
    public readonly dbPath: string;
    /** The copy of the casino map that the editor saves to. */
    public readonly mapPath: string;
    private readonly runDir: string;
    private readonly options: StackOptions;
    private server: ManagedProcess | null = null;
    private webpack: ManagedProcess | null = null;

    private constructor(options: StackOptions, clientPort: number, serverPort: number, runDir: string) {
        this.options = options;
        this.clientPort = clientPort;
        this.serverPort = serverPort;
        this.runDir = runDir;
        this.dbPath = join(runDir, "table.sqlite");
        this.mapPath = join(runDir, "casino-map.json");
        writeFileSync(this.mapPath, options.casinoMap ?? "");
    }

    public get clientUrl(): string {
        return `http://${LOOPBACK}:${this.clientPort}`;
    }

    public get serverUrl(): string {
        return `http://${LOOPBACK}:${this.serverPort}`;
    }

    public static async start(options: StackOptions = {}): Promise<LocalMultiplayerStack> {
        const outDir = ensureServerBuild();
        const clientPort = await allocateFreePort();
        const serverPort = await allocateFreePort();
        const runDir = join(SCRATCH_ROOT, `mp-e2e-run-${randomUUID().slice(0, 8)}`);
        mkdirSync(runDir, { recursive: true });
        scratchDirsToRemove.add(runDir);
        const stack = new LocalMultiplayerStack(options, clientPort, serverPort, runDir);
        try {
            if (options.startServer !== false) {
                await stack.launchServer(outDir, options);
            }
            await stack.launchWebpack();
        } catch (error) {
            await stack.cleanup();
            throw error;
        }
        return stack;
    }

    public async healthz(): Promise<HealthzResponse> {
        const response = await fetch(`${this.serverUrl}/healthz`);
        return (await response.json()) as HealthzResponse;
    }

    /** Stops only the service. The database and the dev server stay. */
    public async stopServer(): Promise<void> {
        if (this.server === null) {
            return;
        }
        const { child } = this.server;
        this.server = null;
        await killProcessTree(child);
        await waitFor(
            async () => !(await isPortInUse(this.serverPort)),
            "Service port release",
            () => "",
        );
    }

    /** Starts the real compiled service on the same port and database, restoring saved tables. */
    public async restartServer(shoeCards?: readonly string[], dice?: readonly number[]): Promise<void> {
        await this.stopServer();
        await this.launchServer(ensureServerBuild(), { shoeCards, dice });
    }

    public async cleanup(): Promise<void> {
        const children = [this.webpack?.child, this.server?.child].filter(
            (child): child is ChildProcess => child !== undefined,
        );
        this.webpack = null;
        this.server = null;
        await Promise.all(children.map((child) => killProcessTree(child)));
        try {
            removeDirectory(this.runDir);
            scratchDirsToRemove.delete(this.runDir);
        } catch {
            // Left for the exit handler to retry.
        }
    }

    private async launchServer(
        outDir: string,
        { shoeCards, dice }: Pick<StackOptions, "shoeCards" | "dice">,
    ): Promise<void> {
        const env: NodeJS.ProcessEnv = {
            NODE_ENV: "test",
            HOST: LOOPBACK,
            PORT: String(this.serverPort),
            DB_PATH: this.dbPath,
            ALLOWED_ORIGINS: this.clientUrl,
            COOKIE_SECURE: "false",
            TRUST_PROXY: "false",
            MAX_TABLES: String(this.options.maxTables ?? 2),
            MAX_SEATS: String(this.options.maxSeats ?? 7),
            LOG_LEVEL: "warn",
        };
        const scripted = shoeCards !== undefined || dice !== undefined;
        const args = scripted
            ? [join(CLIENT_ROOT, "e2e", "helpers", "run-fixed-shoe-server.cjs")]
            : [join(outDir, "server", "src", "index.js")];
        if (scripted) {
            env.DSB_E2E_SERVER_OUT_DIR = outDir;
            env.DSB_E2E_SHOE_CARDS = (shoeCards ?? []).join(",");
            env.DSB_E2E_DICE = (dice ?? []).join(",");
        }
        const managed = spawnManaged(process.execPath, args, env, SERVER_ROOT);
        this.server = managed;
        const describe = (): string => `Service output:\n${managed.logs.join("\n")}`;
        await waitFor(
            async () => {
                if (managed.child.exitCode !== null) {
                    throw new Error(`The service exited early.\n${describe()}`);
                }
                return (await this.healthz()).status === "ok";
            },
            "Service /healthz",
            describe,
        );
    }

    private async launchWebpack(): Promise<void> {
        const managed = spawnManaged(
            process.execPath,
            [join(CLIENT_ROOT, "e2e", "helpers", "run-webpack-dev.cjs")],
            {
                DSB_E2E_CLIENT_PORT: String(this.clientPort),
                DSB_E2E_SERVER_PORT: String(this.serverPort),
                DSB_MULTIPLAYER_URL: this.options.multiplayerUrl ?? "/",
                // Always the copy, so that no test can change the real casino.
                DSB_CASINO_MAP_FILE: this.mapPath,
            },
            CLIENT_ROOT,
        );
        this.webpack = managed;
        const describe = (): string => `Dev server output:\n${managed.logs.join("\n")}`;
        await waitFor(
            async () => {
                if (managed.child.exitCode !== null) {
                    throw new Error(`The dev server exited early.\n${describe()}`);
                }
                if (!managed.logs.includes(WEBPACK_READY_LINE)) {
                    return false;
                }
                return (await fetch(`${this.clientUrl}/`)).status === 200;
            },
            "Dev server page",
            describe,
        );
    }
}

async function isPortInUse(port: number): Promise<boolean> {
    try {
        await fetch(`http://${LOOPBACK}:${port}/healthz`);
        return true;
    } catch {
        return false;
    }
}
