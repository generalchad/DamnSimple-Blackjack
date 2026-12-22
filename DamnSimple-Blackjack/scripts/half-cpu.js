// Runs a command, and everything it starts, on at most half the computer's processor and memory, so a heavy
// test run leaves the rest for whoever is using it.
// Usage: node scripts/half-cpu.js <command> [arguments]
const { execFileSync, spawn } = require("node:child_process");
const os = require("node:os");
const path = require("node:path");

// Full paths, so nothing else called by these names can run in their place.
const POWERSHELL = path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
);
const TASKSET = "/usr/bin/taskset";

/**
 * Puts this process in a Windows job, which its children join and cannot leave, and caps the job's share of
 * processor time and memory. Choosing cores for it does not work: the browser's software 3D uses the rest anyway.
 */
const WINDOWS_JOB = `
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
public static class HalfJob {
    [StructLayout(LayoutKind.Sequential)] struct Basic {
        public long PerProcessTime, PerJobTime; public uint Flags; public UIntPtr MinSet, MaxSet;
        public uint ActiveProcesses; public UIntPtr Affinity; public uint Priority, Scheduling;
    }
    [StructLayout(LayoutKind.Sequential)] struct Extended {
        public Basic Basic; public ulong Io1, Io2, Io3, Io4, Io5, Io6;
        public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
    }
    [StructLayout(LayoutKind.Sequential)] struct CpuRate { public uint Flags, Rate; }
    [DllImport("kernel32", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Extended info, int size);
    [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref CpuRate info, int size);
    static void Check(bool ok) { if (!ok) throw new Win32Exception(); }
    public static void Limit(int pid, ulong memory) {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        Check(job != IntPtr.Zero);
        var limits = new Extended();
        limits.Basic.Flags = 0x200; // only the memory limit is set
        limits.JobMemory = (UIntPtr)memory;
        Check(SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)));
        var rate = new CpuRate { Flags = 0x1 | 0x4, Rate = 5000 }; // a hard cap of 50.00%
        Check(SetInformationJobObject(job, 15, ref rate, Marshal.SizeOf(rate)));
        Check(AssignProcessToJobObject(job, Process.GetProcessById(pid).Handle));
    }
}
"@
`;

function limitThisProcess() {
    const halfTheMemory = Math.floor(os.totalmem() / 2);
    if (process.platform === "win32") {
        const script = `${WINDOWS_JOB}\n[HalfJob]::Limit(${process.pid}, ${halfTheMemory})`;
        const encoded = Buffer.from(script, "utf16le").toString("base64");
        execFileSync(POWERSHELL, ["-NoProfile", "-EncodedCommand", encoded], { stdio: "pipe" });
    } else if (process.platform === "linux") {
        const halfTheCores = Math.max(1, Math.floor(os.cpus().length / 2));
        execFileSync(TASKSET, ["-a", "-p", "-c", `0-${halfTheCores - 1}`, String(process.pid)], { stdio: "pipe" });
    }
    // macOS has nothing like either, and memory is capped on Windows only. The lower priority still helps.
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
}

/** Windows starts npm's commands through a shell, which takes one line of text. */
function quote(part) {
    return /[\s"&|<>^]/.test(part) ? `"${part.replaceAll('"', String.raw`\"`)}"` : part;
}

const [command, ...args] = process.argv.slice(2);
if (command === undefined) {
    console.error("Usage: node scripts/half-cpu.js <command> [arguments]");
    process.exit(2);
}

// Nobody is using a CI machine for anything else.
if (!process.env.CI) {
    try {
        limitThisProcess();
    } catch (error) {
        console.warn(`Running without a limit on processor and memory: ${error.stderr || error.message}`);
    }
}

const child =
    process.platform === "win32"
        ? spawn([command, ...args].map(quote).join(" "), { stdio: "inherit", shell: true })
        : spawn(command, args, { stdio: "inherit" });
child.on("error", (error) => {
    console.error(error.message);
    process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 1));
