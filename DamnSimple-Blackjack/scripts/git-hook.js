// Runs the checks of a git hook. The files in .githooks/ call it from the Git root.
// Usage: node scripts/git-hook.js pre-commit | pre-push
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { findProgram } = require("./find-program");

const GIT = findProgram("git");
const ROOT = path.resolve(__dirname, "..", "..");
const CLIENT = path.join(ROOT, "DamnSimple-Blackjack");
const SERVER = path.join(ROOT, "server");

const CLIENT_FOLDERS = ["DamnSimple-Blackjack/"];
/** The server also compiles the shared multiplayer code, and tests that it can read the casino map. */
const SERVER_FOLDERS = ["server/", "DamnSimple-Blackjack/src/multiplayer/", "DamnSimple-Blackjack/src/casino/floor/"];

const PRE_COMMIT_CHECKS = [
    { directory: CLIENT, command: "npx tsc --noEmit" },
    { directory: CLIENT, command: "npx tsc -p tsconfig.jest.json --noEmit" },
    { directory: CLIENT, command: "npm run typecheck:e2e" },
    { directory: CLIENT, command: "npm run lint" },
    { directory: CLIENT, command: "npm run format:check" },
    { directory: SERVER, command: "npm run typecheck" },
    { directory: SERVER, command: "npx tsc -p tsconfig.jest.json --noEmit" },
    { directory: SERVER, command: "npm run lint" },
    { directory: SERVER, command: "npm run format:check" },
];

/** Git tells a hook which repository it is in through these. A test that starts git must not inherit them. */
function environmentWithoutGit() {
    return Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
}

function listFiles(gitArguments) {
    return execFileSync(GIT, gitArguments, { stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .split("\0");
}

function isTouched(files, folders) {
    return files.some((file) => folders.some((folder) => file.startsWith(folder)));
}

function requireInstalled(directories) {
    const missing = directories.filter((directory) => !fs.existsSync(path.join(directory, "node_modules")));
    if (missing.length > 0) {
        throw new Error(`Run "npm ci" first in: ${missing.join(", ")}`);
    }
}

/** Runs a check, showing its output as it goes or, if quiet, only when it fails. */
function runCheck({ directory, command }, isQuiet) {
    return new Promise((resolve) => {
        const child = spawn(command, {
            cwd: directory,
            env: environmentWithoutGit(),
            shell: true,
            stdio: ["ignore", isQuiet ? "pipe" : "inherit", isQuiet ? "pipe" : "inherit"],
        });
        let output = "";
        child.stdout?.on("data", (data) => (output += data));
        child.stderr?.on("data", (data) => (output += data));
        child.on("close", (code) => {
            if (code !== 0) {
                console.error(`Failed in ${path.basename(directory)}: ${command}\n${output}`);
            }
            resolve(code === 0);
        });
    });
}

function hasNoSecrets() {
    const scan = spawnSync(process.execPath, [path.join(__dirname, "secret-scan.js"), "--staged"], {
        stdio: "inherit",
    });
    if (scan.status !== 0) {
        return false;
    }
    const gitleaks = findProgram("gitleaks");
    return (
        gitleaks === undefined ||
        spawnSync(gitleaks, ["protect", "--staged", "--redact"], { stdio: "inherit" }).status === 0
    );
}

async function preCommit() {
    if (!hasNoSecrets()) {
        return false;
    }
    const staged = listFiles(["diff", "--cached", "--name-only", "-z"]);
    const directories = [
        ...(isTouched(staged, CLIENT_FOLDERS) ? [CLIENT] : []),
        ...(isTouched(staged, SERVER_FOLDERS) ? [SERVER] : []),
    ];
    requireInstalled(directories);
    const checks = PRE_COMMIT_CHECKS.filter(({ directory }) => directories.includes(directory));
    return (await Promise.all(checks.map((check) => runCheck(check, true)))).every(Boolean);
}

/** Git lists what is being pushed on standard input. Deleting a branch pushes an id of zeros. */
function readPushedCommits() {
    const lines = fs.readFileSync(0, "utf8").split("\n").filter(Boolean);
    return lines.map((line) => line.split(" ")[1]).filter((id) => !/^0+$/.test(id));
}

function changesServer(commit) {
    try {
        return isTouched(listFiles(["diff", "--name-only", "-z", `origin/main...${commit}`]), SERVER_FOLDERS);
    } catch {
        // Without a main to compare with, test everything.
        return true;
    }
}

async function prePush() {
    const commits = readPushedCommits();
    if (commits.length === 0) {
        return true;
    }
    const directories = commits.some(changesServer) ? [CLIENT, SERVER] : [CLIENT];
    requireInstalled(directories);
    // One at a time, because each suite already takes half the computer.
    for (const directory of directories) {
        if (!(await runCheck({ directory, command: "npm test" }, false))) {
            return false;
        }
    }
    return true;
}

const hook = { "pre-commit": preCommit, "pre-push": prePush }[process.argv[2]];
if (hook === undefined) {
    console.error("Usage: node scripts/git-hook.js pre-commit | pre-push");
    process.exit(2);
}
hook().then(
    (passed) => {
        process.exitCode = passed ? 0 : 1;
    },
    (error) => {
        console.error(error.message);
        process.exitCode = 1;
    },
);
