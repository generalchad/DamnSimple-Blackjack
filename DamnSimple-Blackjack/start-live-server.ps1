$ErrorActionPreference = "Stop"

$projectMarker = Split-Path -Leaf $PSScriptRoot
$port = 5555
$webpack = Join-Path $PSScriptRoot "node_modules\.bin\webpack.cmd"

if (-not (Test-Path -LiteralPath $webpack)) {
    throw "Webpack is missing. Run 'npm.cmd ci' in $PSScriptRoot first."
}

function Get-GameDevServer {
    $processesById = @{}
    foreach ($process in Get-CimInstance -ClassName Win32_Process -ErrorAction Stop) {
        $processesById[[int]$process.ProcessId] = $process
    }

    $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop)
    foreach ($group in ($listeners | Group-Object -Property OwningProcess)) {
        $processId = [int]$group.Name
        if (-not $processesById.ContainsKey($processId)) {
            continue
        }

        $process = $processesById[$processId]
        $commandLine = [string]$process.CommandLine
        if (
            [string]::IsNullOrWhiteSpace($commandLine) -or
            $commandLine -notmatch "(?i)webpack" -or
            $commandLine -notmatch "(?i)webpack\.dev\.js" -or
            $commandLine -notmatch "(?i)\bserve\b" -or
            $commandLine.IndexOf($projectMarker, [StringComparison]::OrdinalIgnoreCase) -lt 0
        ) {
            continue
        }

        $ports = @($group.Group | ForEach-Object { [int]$_.LocalPort } | Sort-Object -Unique)
        [pscustomobject]@{
            ProcessId   = $processId
            Name        = $process.Name
            Ports       = $ports -join ", "
            CommandLine = $commandLine
        }
    }
}

$existingServers = @(Get-GameDevServer)
$existingProcessIds = @($existingServers | ForEach-Object { [int]$_.ProcessId })
$unrecognizedListeners = @(
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $existingProcessIds -notcontains [int]$_.OwningProcess }
)
if ($unrecognizedListeners.Count -gt 0) {
    $owners = foreach ($processId in ($unrecognizedListeners.OwningProcess | Sort-Object -Unique)) {
        $process = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
        if ($process) {
            "$processId ($($process.Name))"
        } else {
            [string]$processId
        }
    }
    throw "Port $port is occupied by $($owners -join ', '). It was left untouched; no game servers were stopped."
}

if ($existingServers.Count -gt 0) {
    Write-Host "Found existing game development server(s):"
    $existingServers |
        Select-Object ProcessId, Name, Ports |
        Format-Table -AutoSize |
        Out-Host

    $answer = Read-Host "Stop these servers and start a fresh one on port $port? [y/N]"
    if ($answer -notmatch "^(?i:y|yes)$") {
        Write-Host "No servers were stopped; no new server was started."
        return
    }

    foreach ($server in $existingServers) {
        $currentProcess = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $($server.ProcessId)" -ErrorAction SilentlyContinue
        if (-not $currentProcess -or $currentProcess.CommandLine -ne $server.CommandLine) {
            continue
        }

        Stop-Process -Id $server.ProcessId -ErrorAction Stop
    }

    $deadline = (Get-Date).AddSeconds(10)
    do {
        Start-Sleep -Milliseconds 250
        $remainingServers = @(Get-GameDevServer)
    } while ($remainingServers.Count -gt 0 -and (Get-Date) -lt $deadline)

    if ($remainingServers.Count -gt 0) {
        $remainingIds = $remainingServers.ProcessId -join ", "
        throw "Could not stop existing game server process(es): $remainingIds"
    }
}

$portListeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
if ($portListeners.Count -gt 0) {
    $owners = foreach ($processId in ($portListeners.OwningProcess | Sort-Object -Unique)) {
        $process = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
        if ($process) {
            "$processId ($($process.Name))"
        } else {
            [string]$processId
        }
    }
    throw "Port $port is occupied by $($owners -join ', '). It was left untouched."
}

Write-Host "Starting the game at http://127.0.0.1:$port/"
Push-Location $PSScriptRoot
try {
    & $webpack serve --config webpack.dev.js --host 127.0.0.1 --port $port --no-open
    if ($LASTEXITCODE -ne 0) {
        throw "The development server exited with code $LASTEXITCODE."
    }
} finally {
    Pop-Location
}
