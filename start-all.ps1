<#
.SYNOPSIS
    Starts all Proctora development services in separate tabs inside one Windows Terminal window.

.EXAMPLE
    .\start-all.ps1
    .\start-all.ps1 -NoRunner
    .\start-all.ps1 -SeparateWindows
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$NoRunner,
    [switch]$SeparateWindows
)

$ErrorActionPreference = "Stop"

$services = @(
    @{ Name = "Backend";       Dir = Join-Path $PSScriptRoot "backend";        Cmd = "pnpm dev" }
    @{ Name = "Frontend";      Dir = Join-Path $PSScriptRoot "frontend";       Cmd = "pnpm dev" }
    @{ Name = "Admin Console"; Dir = Join-Path $PSScriptRoot "admin-frontend"; Cmd = "pnpm dev" }
    @{ Name = "AI Service";    Dir = Join-Path $PSScriptRoot "ai-service";     Cmd = "uv run dev" }
)

if (-not $NoRunner) {
    $services += @{ Name = "Code Runner"; Dir = Join-Path $PSScriptRoot "runner"; Cmd = "pnpm dev" }
}

$validServices = @()
foreach ($svc in $services) {
    if (-not (Test-Path -LiteralPath $svc.Dir -PathType Container)) {
        Write-Warning "Skipping $($svc.Name): directory not found at $($svc.Dir)"
        continue
    }
    $validServices += $svc
}

if ($validServices.Count -eq 0) {
    Write-Warning "No valid service directories found."
    exit 1
}

$psExe = Get-Command powershell.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
if (-not $psExe) {
    $psExe = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
}

# Build a clean PATH combining the active session PATH with Machine & User PATHs
# so Windows Terminal tabs inherit pnpm, node, uv, etc. even if wt.exe had a stale env.
$pathParts = New-Object System.Collections.Generic.List[string]
$seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($raw in @(
    $env:PATH,
    [Environment]::GetEnvironmentVariable("PATH", "Machine"),
    [Environment]::GetEnvironmentVariable("PATH", "User")
)) {
    if ([string]::IsNullOrWhiteSpace($raw)) { continue }
    foreach ($entry in ($raw -split ';')) {
        $trimmed = $entry.Trim()
        if ($trimmed -and $seen.Add($trimmed)) {
            $pathParts.Add($trimmed)
        }
    }
}
$effectivePath = ($pathParts -join ';').Replace("'", "''")

function New-EncodedTabCommand {
    param(
        [string]$WindowTitle,
        [string]$PathValue,
        [string]$CommandToRun
    )
    $script = @"
`$Host.UI.RawUI.WindowTitle = '$($WindowTitle.Replace("'", "''"))'
`$env:PATH = '$PathValue'
$CommandToRun
"@
    return [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($script))
}

$wtCmd = Get-Command wt.exe -ErrorAction SilentlyContinue
if (-not $SeparateWindows -and $wtCmd) {
    $tabCommands = foreach ($svc in $validServices) {
        $encoded = New-EncodedTabCommand -WindowTitle $svc.Name -PathValue $effectivePath -CommandToRun $svc.Cmd
        "new-tab --title `"$($svc.Name)`" --suppressApplicationTitle -d `"$($svc.Dir)`" `"$psExe`" -NoExit -EncodedCommand $encoded"
    }

    $wtArgLine = "-w new " + ($tabCommands -join " ; ")

    if ($PSCmdlet.ShouldProcess("Windows Terminal ($($validServices.Count) tabs)", "Launch all Proctora services in one window")) {
        Start-Process -FilePath $wtCmd.Source -ArgumentList $wtArgLine
        foreach ($svc in $validServices) {
            Write-Host "Tab [$($svc.Name)] -> $($svc.Cmd) ($($svc.Dir))" -ForegroundColor Green
        }
    }
    exit 0
}

if (-not $SeparateWindows -and -not $wtCmd) {
    Write-Warning "Windows Terminal (wt.exe) was not found; falling back to separate PowerShell windows."
}

foreach ($svc in $validServices) {
    $encoded = New-EncodedTabCommand -WindowTitle "Proctora - $($svc.Name)" -PathValue $effectivePath -CommandToRun $svc.Cmd

    if ($PSCmdlet.ShouldProcess($svc.Dir, "Start $($svc.Name) ($($svc.Cmd))")) {
        Start-Process -FilePath $psExe -WorkingDirectory $svc.Dir -ArgumentList "-NoExit", "-EncodedCommand", $encoded
        Write-Host "Started $($svc.Name) -> $($svc.Cmd)" -ForegroundColor Green
    }
}
