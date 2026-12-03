param([switch]$InitializeAuthKeys)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$envPath = Join-Path $root '.env'
if (-not (Test-Path -LiteralPath $envPath)) { throw 'Create the gitignored root .env with the local SQL credential first.' }
Push-Location $root
try {
    # Sandbox/host identities can differ. Trust only this explicit workspace for this read-only command.
    # No global safe.directory or execution-policy setting is changed.
    git -c "safe.directory=$($root.Replace('\','/'))" check-ignore -q .env
    if ($LASTEXITCODE -ne 0) { throw 'Refusing secret initialization: .env must be ignored by git.' }
} finally { Pop-Location }
$values = @{}
foreach ($line in [IO.File]::ReadAllLines($envPath)) {
    if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
        $parts = $line.Split('=', 2); $values[$parts[0].Trim()] = $parts[1].Trim()
    }
}
if ([string]::IsNullOrWhiteSpace($values['MSSQL_SA_PASSWORD'])) { throw 'Local MSSQL_SA_PASSWORD is missing; no secret value is printed.' }
if ($InitializeAuthKeys) {
    $additions = @()
    foreach ($key in @('Auth__SigningKey','Auth__DevelopmentResetKey')) {
        if ([string]::IsNullOrWhiteSpace($values[$key])) {
            $bytes = New-Object byte[] 64; $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes); $values[$key] = [Convert]::ToBase64String($bytes) } finally { $rng.Dispose() }
            $additions += "$key=$($values[$key])"
        }
    }
    foreach ($entry in @{Auth__Issuer='https://evora.local';Auth__Audience='evora-mobile'}.GetEnumerator()) {
        if ([string]::IsNullOrWhiteSpace($values[$entry.Key])) { $values[$entry.Key]=$entry.Value; $additions += "$($entry.Key)=$($entry.Value)" }
    }
    if ($additions.Count) { [IO.File]::AppendAllText($envPath, "`n# Local authentication development settings; do not share.`n" + ($additions -join "`n") + "`n", (New-Object Text.UTF8Encoding($false))) }
}
foreach ($key in $values.Keys) { if ($key.StartsWith('Auth__')) { [Environment]::SetEnvironmentVariable($key, $values[$key], 'Process') } }
$port = if ($values['MSSQL_PORT']) { $values['MSSQL_PORT'] } else { '14333' }
if ($port -ne '14333') { throw 'Local phase migration/test tools require EVORA port 14333; no connection was modified.' }
$connection = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
$connection['Data Source'] = '127.0.0.1,14333'; $connection['Initial Catalog'] = 'Evora'; $connection['User ID'] = 'sa'
$connection['Password'] = $values['MSSQL_SA_PASSWORD']; $connection['Encrypt'] = $true; $connection['TrustServerCertificate'] = $true; $connection['Connect Timeout'] = 5
$env:ConnectionStrings__Evora = $connection.get_ConnectionString()
$env:EVORA_AUTH_TEST_CONNECTION = $connection.get_ConnectionString()
Write-Output 'Development process environment configured for local Evora database; no secret values printed.'
