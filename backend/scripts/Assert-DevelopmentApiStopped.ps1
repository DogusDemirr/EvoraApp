$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { return }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$expected = Join-Path $root 'backend/src/Evora.API/bin/Debug/net10.0/Evora.API.exe'
$running = @(Get-Process -Name Evora.API -ErrorAction SilentlyContinue | Where-Object {
    try { [string]::Equals($_.Path, $expected, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
})
if ($running.Count) {
    $ids = ($running | ForEach-Object Id) -join ', '
    throw "EVORA Debug API is already running (PID: $ids) and locks its build files. Use Ctrl+C in its terminal or backend/scripts/Stop-Development.ps1 before rebuilding/restarting. No process was stopped."
}
