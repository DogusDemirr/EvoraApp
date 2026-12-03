param([string]$LanIp, [int]$Port = 0)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path $PSScriptRoot 'Assert-DevelopmentApiStopped.ps1')
$project = Join-Path $root 'backend/src/Evora.API'
$localDotnet = Join-Path $root '.tools/dotnet/dotnet.exe'
$dotnet = if (Test-Path -LiteralPath $localDotnet) { $localDotnet } else { (Get-Command dotnet -ErrorAction Stop).Source }

# Select a physical, connected adapter with an IPv4 gateway. VPN/WSL/Hyper-V
# adapters are not hardware interfaces. Never guess when several LANs qualify.
$hardware = @(Get-NetAdapter | Where-Object { $_.HardwareInterface -and $_.Status -eq 'Up' } | ForEach-Object { $_.ifIndex })
$candidates = @(Get-NetIPConfiguration | Where-Object { $_.InterfaceIndex -in $hardware -and $_.IPv4DefaultGateway } | ForEach-Object {
    foreach ($address in $_.IPv4Address.IPAddress) {
        if ($address -match '^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$') { $address }
    }
} | Sort-Object -Unique)
if ($LanIp) {
    if ($LanIp -notin $candidates) { throw 'LanIp must be a private IPv4 assigned to a connected physical adapter with a gateway.' }
} elseif ($candidates.Count -eq 1) {
    $LanIp = $candidates[0]
} else { throw 'No unique physical private LAN IPv4 found. Check Wi-Fi/Ethernet and pass -LanIp explicitly.' }
if ($Port -eq 0) {
    $settings = Get-Content -LiteralPath (Join-Path $project 'Properties/launchSettings.json') -Raw | ConvertFrom-Json
    $Port = ([Uri]($settings.profiles.'Evora.API'.applicationUrl.Split(';')[0])).Port
}
if ($Port -lt 1 -or $Port -gt 65535) { throw 'Development API port must be between 1 and 65535.' }
if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) {
    throw "Port $Port is already in use. Check the existing EVORA health endpoint; no process was stopped."
}

# Process-only Development binding/host exceptions. Production appsettings, firewall,
# SQL ports, other processes and User Secrets are never changed by this launcher.
$names = @('ASPNETCORE_ENVIRONMENT','DOTNET_ENVIRONMENT','ASPNETCORE_URLS','AllowedHosts')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    $env:DOTNET_ENVIRONMENT = 'Development'
    $env:ASPNETCORE_URLS = "http://127.0.0.1:$Port;http://${LanIp}:$Port"
    $env:AllowedHosts = "localhost;127.0.0.1;$LanIp"
    Write-Output "EVORA Development LAN API: http://${LanIp}:$Port (physical adapter). Firewall unchanged."
    & $dotnet run --project $project --no-launch-profile
    $result = $LASTEXITCODE
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
}
exit $result
