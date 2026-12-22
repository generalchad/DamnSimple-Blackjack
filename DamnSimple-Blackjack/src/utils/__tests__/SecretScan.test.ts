import { execFileSync, spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const SCANNER = path.resolve(__dirname, "../../../scripts/secret-scan.js");

// Joined here so that this file does not look like it holds secrets itself.
const SECRETS = {
    "private key": ["-----BEGIN RSA PRIVATE", " KEY-----"].join(""),
    "AWS access key": ["AKIA", "ABCDEFGHIJKLMNOP"].join(""),
    "GitHub token": ["ghp_", "a1".repeat(18)].join(""),
    "OpenAI or Anthropic key": ["sk-", "ant-api03-", "a1".repeat(20)].join(""),
    "Google API key": ["AIza", "a".repeat(35)].join(""),
    "Slack token": ["xoxb-", "1234567890-abcdefghij"].join(""),
    "Stripe live key": ["sk_live_", "a1".repeat(12)].join(""),
    "npm token": ["npm_", "a1".repeat(18)].join(""),
    "secret in an assignment": ["ADMIN_TOKEN=", "a1".repeat(16)].join(""),
};

describe("secret-scan.js", () => {
    // A git hook that runs this suite names the real repository in these variables.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
    let repository: string;

    const git = (...args: string[]) => execFileSync("git", args, { cwd: repository, env, stdio: "pipe" });

    function stage(file: string, content: string): void {
        fs.writeFileSync(path.join(repository, file), content);
        git("add", "--force", file);
    }

    function scan(mode: string): { status: number | null; output: string } {
        const result = spawnSync(process.execPath, [SCANNER, mode], { cwd: repository, env, encoding: "utf8" });
        return { status: result.status, output: result.stdout + result.stderr };
    }

    beforeEach(() => {
        repository = fs.mkdtempSync(path.join(os.tmpdir(), "dsb-secret-scan-"));
        git("init", "--quiet");
    });

    afterEach(() => {
        fs.rmSync(repository, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    it("names the file, line and kind of every secret without repeating it", () => {
        Object.values(SECRETS).forEach((secret, index) => stage(`file${index}.txt`, `first line\n${secret}\n`));
        const { status, output } = scan("--staged");
        expect(status).toBe(1);
        Object.entries(SECRETS).forEach(([name, secret], index) => {
            expect(output).toContain(`file${index}.txt:2: ${name}`);
            expect(output).not.toContain(secret);
        });
    });

    it("refuses files that usually hold secrets, but not the example", () => {
        [".env", ".env.production", "server.pem", "server.key", ".env.example"].forEach((file) =>
            stage(file, "PORT=1\n"),
        );
        const { status, output } = scan("--staged");
        expect(status).toBe(1);
        expect(output).toContain(".env: ");
        expect(output).toContain(".env.production: ");
        expect(output).toContain("server.pem: ");
        expect(output).toContain("server.key: ");
        expect(output).not.toContain(".env.example");
    });

    it("passes ordinary code, binary files and lines marked as harmless", () => {
        stage(
            "code.ts",
            'const token = readToken();\nconst password = "short";\nconst sessionToken = createSessionTokenForGuest();\n',
        );
        stage("image.bin", `\0${SECRETS["AWS access key"]}`);
        stage("fixture.ts", `${SECRETS["npm token"]} // secret-scan:allow\n`);
        expect(scan("--staged")).toEqual({ status: 0, output: "" });
    });

    it("reads what is staged, not what is on disk", () => {
        stage("settings.txt", SECRETS["GitHub token"]);
        fs.writeFileSync(path.join(repository, "settings.txt"), "clean");
        expect(scan("--staged").status).toBe(1);
        git("add", "settings.txt");
        fs.writeFileSync(path.join(repository, "settings.txt"), SECRETS["GitHub token"]);
        expect(scan("--staged").status).toBe(0);
    });

    it("finds secrets that are already committed only when asked for every file", () => {
        stage("old.txt", SECRETS["Slack token"]);
        git(
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.com",
            "commit",
            "--quiet",
            "--no-verify",
            "-m",
            "old",
        );
        expect(scan("--staged").status).toBe(0);
        expect(scan("--all").status).toBe(1);
    });

    it("refuses to run without a mode", () => {
        expect(scan("").status).toBe(2);
    });
});
