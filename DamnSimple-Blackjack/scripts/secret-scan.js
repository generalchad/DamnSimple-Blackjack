// Looks for passwords, keys and tokens in files git is about to keep. It never prints what it found.
// Usage: node scripts/secret-scan.js --staged | --all
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { findProgram } = require("./find-program");

const GIT = findProgram("git");
const MAX_GIT_OUTPUT_BYTES = 1024 * 1024 * 1024;

/** Put this on a line that only looks like a secret. */
const ALLOW_MARKER = "secret-scan:allow";

const SECRET_PATTERNS = [
    { name: "private key", pattern: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/ },
    { name: "AWS access key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
    { name: "GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}/ },
    { name: "GitHub token", pattern: /\bgithub_pat_\w{60,}/ },
    { name: "OpenAI or Anthropic key", pattern: /\bsk-[A-Za-z0-9_-]{32,}/ },
    { name: "Google API key", pattern: /\bAIza[A-Za-z0-9_-]{35}/ },
    { name: "Slack token", pattern: /\bxox[abeprs]-[A-Za-z0-9-]{20,}/ },
    { name: "Stripe live key", pattern: /\b[rs]k_live_[A-Za-z0-9]{20,}/ },
    { name: "npm token", pattern: /\bnpm_[A-Za-z0-9]{36}\b/ },
    {
        name: "secret in an assignment",
        pattern: /(?:api_?key|secret|token|password)["']?\s*[:=]\s*["']?(?=[\w+/=-]*\d)[\w+/=-]{24,}/i,
    },
];

function isSecretFile(file) {
    const name = path.posix.basename(file).toLowerCase();
    const isEnvFile = name === ".env" || (name.startsWith(".env.") && name !== ".env.example");
    return isEnvFile || name.endsWith(".pem") || name.endsWith(".key");
}

function findInText(file, text) {
    return text.split("\n").flatMap((line, index) => {
        const match = line.includes(ALLOW_MARKER)
            ? undefined
            : SECRET_PATTERNS.find(({ pattern }) => pattern.test(line));
        return match === undefined ? [] : [`${file}:${index + 1}: ${match.name}`];
    });
}

function git(args, options = {}) {
    return execFileSync(GIT, args, { maxBuffer: MAX_GIT_OUTPUT_BYTES, ...options });
}

/** Reads files as git holds them in its index, because that is what a commit takes, not the copy on disk. */
function readStagedFiles(files, root) {
    const output = git(["cat-file", "--batch"], { cwd: root, input: files.map((file) => `:${file}\n`).join("") });
    const contents = new Map();
    let offset = 0;
    for (const file of files) {
        const headerEnd = output.indexOf("\n", offset);
        const [, type, size] = output.toString("utf8", offset, headerEnd).split(" ");
        offset = headerEnd + 1;
        if (type === "blob") {
            contents.set(file, output.subarray(offset, offset + Number(size)));
            offset += Number(size) + 1;
        } else {
            throw new Error(`Git could not read ${file} from the index.`);
        }
    }
    return contents;
}

function main(mode) {
    const listArgs = {
        "--staged": ["diff", "--cached", "--name-only", "--diff-filter=d", "--ignore-submodules", "-z"],
        "--all": ["ls-files", "-z"],
    }[mode];
    if (listArgs === undefined) {
        console.error("Usage: node scripts/secret-scan.js --staged | --all");
        return 2;
    }
    const root = git(["rev-parse", "--show-toplevel"]).toString().trim();
    const files = git(listArgs, { cwd: root }).toString().split("\0").filter(Boolean);
    const findings = files.filter(isSecretFile).map((file) => `${file}: a file of this name usually holds secrets`);
    for (const [file, content] of readStagedFiles(files, root)) {
        const isBinary = content.includes(0);
        if (!isBinary) {
            findings.push(...findInText(file, content.toString("utf8")));
        }
    }
    if (findings.length === 0) {
        return 0;
    }
    console.error(`Possible secrets:\n  ${findings.join("\n  ")}`);
    console.error(`Take them out. If a line is harmless, put "${ALLOW_MARKER}" in a comment on it.`);
    return 1;
}

process.exitCode = main(process.argv[2]);
