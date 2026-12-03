[CmdletBinding(SupportsShouldProcess)]
param()
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'This helper is for the Windows development apphost.' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$expected = Join-Path $root 'backend/src/Evora.API/bin/Debug/net10.0/Evora.API.exe'
$running = @(Get-Process -Name Evora.API -ErrorAction SilentlyContinue | Where-Object {
    try { [string]::Equals($_.Path, $expected, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
})
foreach ($process in $running) {
    if ($PSCmdlet.ShouldProcess("Workspace EVORA Debug API PID $($process.Id)", 'Stop development API')) {
        Stop-Process -InputObject $process -ErrorAction Stop
        [void]$process.WaitForExit(10000)
        Write-Output "Stopped only this workspace's EVORA Debug API (PID $($process.Id))."
    }
}
if (-not $running.Count) { Write-Output 'No running EVORA Debug API was found in this workspace.' }
