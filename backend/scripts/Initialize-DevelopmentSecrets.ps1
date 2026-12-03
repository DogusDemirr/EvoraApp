$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$project = Join-Path $root 'backend/src/Evora.API/Evora.API.csproj'
$localDotnet = Join-Path $root '.tools/dotnet/dotnet.exe'
$dotnet = if (Test-Path -LiteralPath $localDotnet) { $localDotnet } else { (Get-Command dotnet -ErrorAction Stop).Source }

# Reuse the established, gitignore-guarded development source. Missing keys are
# generated with RandomNumberGenerator (64 bytes); existing values are preserved.
. (Join-Path $PSScriptRoot 'Set-DevelopmentEnvironment.ps1') -InitializeAuthKeys

$payload = @{}
foreach ($name in @('Issuer','Audience','SigningKey','DevelopmentResetKey','AccessTokenMinutes','RefreshTokenDays','ResetTokenMinutes','PasswordIterations','RegisterLimit','LoginLimit','ForgotLimit','RateWindowSeconds')) {
    $value = [Environment]::GetEnvironmentVariable("Auth__$name", 'Process')
    if ($null -ne $value) { $payload["Auth:$name"] = $value }
}
try {
    if ([string]::IsNullOrWhiteSpace($payload['Auth:Issuer']) -or [string]::IsNullOrWhiteSpace($payload['Auth:Audience']) -or
        [Convert]::FromBase64String($payload['Auth:SigningKey']).Length -lt 32) { throw 'Invalid local auth settings' }
} catch { throw 'Local development auth settings are missing or invalid. No secret values are printed. Review the ignored .env.' }
$payload['ConnectionStrings:Evora'] = $env:ConnectionStrings__Evora

# No secret in command arguments, temp files, console output or diagnostic errors.
# The official CLI merges this JSON into this project's per-user development store.
$start = New-Object Diagnostics.ProcessStartInfo
$start.FileName = $dotnet
$start.Arguments = 'user-secrets set --project "' + $project + '"'
$start.WorkingDirectory = $root
$start.UseShellExecute = $false
$start.CreateNoWindow = $true
$start.RedirectStandardInput = $true
$start.RedirectStandardOutput = $true
$start.RedirectStandardError = $true
$process = New-Object Diagnostics.Process
$process.StartInfo = $start
try {
    [void]$process.Start()
    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()
    $process.StandardInput.Write(($payload | ConvertTo-Json -Compress))
    $process.StandardInput.Close()
    $process.WaitForExit()
    [void]$stdout.GetAwaiter().GetResult()
    [void]$stderr.GetAwaiter().GetResult()
    if ($process.ExitCode -ne 0) { throw 'Development User Secrets initialization failed. CLI output is withheld to protect secrets.' }
} finally {
    $process.Dispose()
    $payload.Clear()
}
Write-Output 'EVORA Development User Secrets configured. Values were not printed. Run initialization again only when local settings change.'
